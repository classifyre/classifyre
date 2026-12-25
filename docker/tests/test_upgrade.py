"""The all-in-one updater (docker/rootfs/opt/classifyre/upgrade.py) against a
fake Docker. docker/scripts/upgrade-smoke.sh runs it against a real one.

    python3 -m unittest discover -s docker/tests
"""

from __future__ import annotations

import contextlib
import copy
import importlib.util
import io
import json
import signal
import sys
import unittest
from pathlib import Path
from typing import Any
from unittest import mock

# The updater sits in the image's file tree: leave no __pycache__ in it.
sys.dont_write_bytecode = True
SOURCE = Path(__file__).parent.parent / "rootfs/opt/classifyre/upgrade.py"
spec = importlib.util.spec_from_file_location("upgrade", SOURCE)
assert spec and spec.loader
upgrade = importlib.util.module_from_spec(spec)
spec.loader.exec_module(upgrade)

OLD_IMAGE = {
    "Env": ["PATH=/usr/bin", "PGDATA=/var/lib/postgresql/data", "CLASSIFYRE_ALLINONE=1"],
    "Entrypoint": ["/entrypoint.sh"],
    "Labels": {"org.opencontainers.image.version": "0.9.8"},
    "Healthcheck": {"Test": ["CMD-SHELL", "curl ping"]},
}


def volume(name: str, destination: str) -> dict[str, Any]:
    return {"Type": "volume", "Name": name, "Destination": destination, "RW": True}


def container(
    name: str = "classifyre",
    *,
    ident: str = "a" * 64,
    image: str = "sha256:old",
    env: list[str] | None = None,
    host: dict[str, Any] | None = None,
    mounts: list[dict[str, Any]] | None = None,
    config: dict[str, Any] | None = None,
    networks: dict[str, Any] | None = None,
    running: bool = True,
) -> dict[str, Any]:
    return {
        "Id": ident,
        "Name": "/" + name,
        "Image": image,
        "State": {"Running": running, "Status": "running" if running else "exited"},
        "Config": {
            **{k: v for k, v in OLD_IMAGE.items() if k != "Env"},
            "Env": OLD_IMAGE["Env"] + (env or []),
            "Hostname": ident[:12],
            **(config or {}),
        },
        "HostConfig": {
            "NetworkMode": "bridge",
            "RestartPolicy": {"Name": "no"},
            "Binds": [
                "classifyre-pgdata:/var/lib/postgresql/data",
                "classifyre-data:/var/lib/classifyre",
                "classifyre-uv-cache:/cache/uv",
            ],
            "PortBindings": {"3000/tcp": [{"HostIp": "", "HostPort": "3000"}]},
            **(host or {}),
        },
        "Mounts": mounts
        if mounts is not None
        else [
            volume("classifyre-pgdata", "/var/lib/postgresql/data"),
            volume("classifyre-data", "/var/lib/classifyre"),
            volume("classifyre-uv-cache", "/cache/uv"),
        ],
        "NetworkSettings": {"Networks": networks or {"bridge": {"Aliases": None}}},
    }


class CreateBody(unittest.TestCase):
    def test_keeps_what_the_person_chose_and_drops_the_old_image_defaults(self) -> None:
        old = container(
            env=["CLASSIFYRE_URL=http://box:8080", "SQL_GATEWAY_ENABLED=false"],
            host={
                "Binds": [
                    "classifyre-pgdata:/var/lib/postgresql/data",
                    "classifyre-data:/var/lib/classifyre",
                    "C:\\Users\\me\\files:/data/files:ro",
                ],
                "Memory": 8 * 1024**3,
                "RestartPolicy": {"Name": "unless-stopped"},
            },
            config={"Labels": {**OLD_IMAGE["Labels"], "team": "data"}},
        )
        body, networks = upgrade.create_body(old, OLD_IMAGE, "classifyre/all-in-one:0.9.10")

        self.assertEqual(body["Image"], "classifyre/all-in-one:0.9.10")
        self.assertEqual(
            body["Env"], ["CLASSIFYRE_URL=http://box:8080", "SQL_GATEWAY_ENABLED=false"]
        )
        self.assertEqual(body["Labels"], {"team": "data"})
        for inherited in ("Entrypoint", "Healthcheck", "Hostname"):
            self.assertNotIn(inherited, body)
        self.assertEqual(body["HostConfig"]["Binds"], old["HostConfig"]["Binds"])
        self.assertEqual(body["HostConfig"]["Memory"], 8 * 1024**3)
        self.assertEqual(body["HostConfig"]["RestartPolicy"], {"Name": "unless-stopped"})
        self.assertIn("3000/tcp", body["ExposedPorts"])
        self.assertEqual(networks, {})

    def test_volumes_docker_named_itself_go_to_the_new_container(self) -> None:
        old = container(
            host={"Binds": None},
            mounts=[
                volume("f00d", "/var/lib/postgresql/data"),
                volume("beef", "/var/lib/classifyre"),
            ],
        )
        body, _ = upgrade.create_body(old, OLD_IMAGE, "new")
        self.assertEqual(
            [(m["Source"], m["Target"]) for m in body["HostConfig"]["Mounts"]],
            [("f00d", "/var/lib/postgresql/data"), ("beef", "/var/lib/classifyre")],
        )

    def test_a_volume_given_with_mount_is_not_added_twice(self) -> None:
        given = {"Type": "volume", "Source": "pg", "Target": "/var/lib/postgresql/data"}
        old = container(
            host={"Binds": None, "Mounts": [given]},
            mounts=[volume("pg", "/var/lib/postgresql/data")],
        )
        body, _ = upgrade.create_body(old, OLD_IMAGE, "new")
        self.assertEqual(body["HostConfig"]["Mounts"], [given])

    def test_networks_aliases_and_hostname(self) -> None:
        ident = "a" * 64
        old = container(
            host={"NetworkMode": "lab"},
            config={"Hostname": "classifyre.local"},
            networks={
                "lab": {"Aliases": [ident[:12], "app"], "IPAMConfig": {"IPv4Address": "10.0.0.5"}},
                "db": {"Aliases": None},
            },
        )
        body, extra = upgrade.create_body(old, OLD_IMAGE, "new")
        self.assertEqual(body["Hostname"], "classifyre.local")
        self.assertEqual(
            body["NetworkingConfig"]["EndpointsConfig"],
            {"lab": {"Aliases": ["app"], "IPAMConfig": {"IPv4Address": "10.0.0.5"}}},
        )
        self.assertEqual(extra, {"db": {}})

    def test_describe_never_shows_environment_values(self) -> None:
        old = container(env=["DATABASE_URL=postgresql://u:hunter2@db/x"])
        body, _ = upgrade.create_body(old, OLD_IMAGE, "new")
        text = "\n".join(upgrade.describe(old, body))
        self.assertIn("-e DATABASE_URL=…", text)
        self.assertNotIn("hunter2", text)
        self.assertIn("-p 3000:3000", text)
        self.assertIn("-v classifyre-pgdata:/var/lib/postgresql/data", text)


class Blockers(unittest.TestCase):
    def test_a_plain_install_can_be_updated(self) -> None:
        self.assertIsNone(upgrade.blockers(container()))

    def test_refuses_what_it_would_break(self) -> None:
        cases = {
            "Docker Compose": container(config={"Labels": {"com.docker.compose.project": "x"}}),
            "--rm": container(host={"AutoRemove": True}),
            "not on a volume": container(env=["PGDATA=/srv/pg"]),
        }
        for words, old in cases.items():
            self.assertIn(words, upgrade.blockers(old) or "", words)

    def test_versions(self) -> None:
        self.assertGreater(upgrade.parse_version("0.9.10"), upgrade.parse_version("v0.9.9"))
        self.assertEqual(upgrade.parse_version("0.9.10-SNAPSHOT"), (0, 9, 10))


class FakeEngine:
    """Containers in a dict, and a record of what was done to them."""

    def __init__(self, *containers: dict[str, Any]) -> None:
        self.by_id = {c["Id"]: copy.deepcopy(c) for c in containers}
        self.calls: list[str] = []
        self.fail: dict[str, str] = {}
        self.new_version_starts = True
        # With a restart policy, Docker starts a version that dies again and
        # again, and calls it running meanwhile.
        self.restarts_dead_version = False
        self.version = "0.9.8"
        self.pg_version: str | None = "18"
        self.pg_state: str | None = None
        self.created = 0
        self.bodies: dict[str, dict[str, Any]] = {}

    def _name(self, ident: str) -> str:
        return upgrade.name_of(self.by_id[ident])

    def _record(self, call: str) -> None:
        self.calls.append(call)
        if call in self.fail:
            raise upgrade.UpgradeError(self.fail[call])

    def containers(self) -> list[dict[str, Any]]:
        return [{"Id": ident} for ident in self.by_id]

    def inspect(self, ident: str) -> dict[str, Any] | None:
        for container_id, found in self.by_id.items():
            if ident in (container_id, upgrade.name_of(found)):
                return copy.deepcopy(found)
        return None

    def image_config(self, image: str) -> dict[str, Any]:
        return OLD_IMAGE

    def ensure_image(self, image: str) -> None:
        self._record(f"pull {image}")

    def read_file(self, ident: str, path: str) -> bytes | None:
        if path.endswith("PG_VERSION"):
            return f"{self.pg_version}\n".encode() if self.pg_version else None
        if path.endswith(".pg-upgrade-state"):
            return self.pg_state.encode() if self.pg_state else None
        return json.dumps({"version": self.version}).encode()

    def owner(self, ident: str, path: str) -> str | None:
        return "101:104"

    def create(self, name: str | None, body: dict[str, Any]) -> str:
        self.created += 1
        ident = f"new{self.created}".ljust(64, "0")
        label = name or "helper"
        script = (body.get("Cmd") or [""])[0]
        if not name:
            if any(e.startswith("PG_TARGET_MAJOR=") for e in (body.get("Env") or [])):
                label = "pg-undo" if "PG_UPGRADE_ACTION=undo" in body["Env"] else "pg-upgrade"
            else:
                label = (
                    "backup" if "mv " in script else "restore" if "-delete" in script else "prune"
                )
        self._record(f"create {label}")
        self.bodies[label] = body
        self.by_id[ident] = {
            "Id": ident,
            "Name": "/" + (name or label),
            "Image": body["Image"],
            "State": {"Running": False, "Status": "created"},
            "Config": body,
            "HostConfig": body.get("HostConfig", {}),
            "helper": not name,
        }
        return ident

    def start(self, ident: str) -> None:
        self._record(f"start {self._name(ident)}")
        found = self.by_id[ident]
        alive = found["Image"] == "sha256:old" or found.get("helper") or self.new_version_starts
        found["State"] = {"Running": alive, "Status": "running" if alive else "exited"}
        if not alive and self.restarts_dead_version:
            found["State"] = {"Running": True, "Restarting": True, "Status": "restarting"}
            found["RestartCount"] = 2

    def stop(self, ident: str, seconds: int = 120) -> None:
        self._record(f"stop {self._name(ident)}")
        self.by_id[ident]["State"] = {"Running": False, "Status": "exited"}

    def rename(self, ident: str, name: str) -> None:
        self._record(f"rename {self._name(ident)} {name}")
        self.by_id[ident]["Name"] = "/" + name

    def remove(self, ident: str) -> None:
        if not self.by_id[ident].get("helper"):
            self._record(f"remove {self._name(ident)}")
        del self.by_id[ident]

    def set_restart_policy(self, ident: str, policy: dict[str, Any]) -> None:
        self._record(f"policy {policy['Name']}")

    def connect_network(self, network: str, ident: str, endpoint: dict[str, Any]) -> None:
        self._record(f"connect {network}")

    def wait(self, ident: str) -> int:
        name = self._name(ident)
        return 1 if f"run {name}" in self.fail else 0

    def logs(self, ident: str, tail: int = 40) -> str:
        return self.fail.get(f"run {self._name(ident)}", "log line")

    def exec_ok(self, ident: str, script: str) -> bool:
        return True


OWN = {"Id": "f" * 64, "Image": "sha256:new", "Config": {"Image": "classifyre/all-in-one:0.9.10"}}


class Upgrade(unittest.TestCase):
    def setUp(self) -> None:
        for sig in (signal.SIGINT, signal.SIGTERM):
            self.addCleanup(signal.signal, sig, signal.getsignal(sig))
        patcher = mock.patch.dict(upgrade.os.environ, {"PG_MAJOR": "18"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_upgrade(self, engine: FakeEngine, **kwargs: Any) -> str:
        upgrader = upgrade.Upgrader(
            engine, OWN, "0.9.10", timeout_minutes=0.001, poll_seconds=0, **kwargs
        )
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            old = upgrader.find(None)
            current = upgrader.check(old)
            assert current
            upgrader.run(old, current)
        return out.getvalue()

    def test_updates_in_place_by_default_without_copying(self) -> None:
        engine = FakeEngine(container())
        out = self.run_upgrade(engine)
        self.assertEqual(
            engine.calls,
            [
                "stop classifyre",
                "rename classifyre classifyre-previous",
                "create classifyre",
                "start classifyre",
                "remove classifyre-previous",
            ],
        )
        self.assertIn("0.9.10 is ready at http://localhost:3000", out)

    def test_with_backup_stops_copies_then_replaces(self) -> None:
        engine = FakeEngine(container())
        out = self.run_upgrade(engine, backup=True)
        self.assertEqual(
            engine.calls,
            [
                "stop classifyre",
                "create backup",
                "start backup",
                "rename classifyre classifyre-previous",
                "create classifyre",
                "start classifyre",
                "remove classifyre-previous",
                "create prune",
                "start prune",
            ],
        )
        self.assertIn("0.9.10 is ready at http://localhost:3000", out)

    def test_with_backup_a_version_that_does_not_start_is_undone_with_the_database(self) -> None:
        engine = FakeEngine(container(host={"RestartPolicy": {"Name": "always"}}))
        engine.new_version_starts = False
        with self.assertRaisesRegex(upgrade.UpgradeError, "Nothing changed"):
            self.run_upgrade(engine, backup=True)
        after = engine.calls[engine.calls.index("start classifyre") + 1 :]
        self.assertEqual(
            after,
            [
                "stop classifyre",
                "remove classifyre",
                "create restore",
                "start restore",
                "rename classifyre-previous classifyre",
                "policy always",
                "start classifyre",
            ],
        )
        self.assertEqual([upgrade.name_of(c) for c in engine.by_id.values()], ["classifyre"])
        self.assertTrue(next(iter(engine.by_id.values()))["State"]["Running"])

    def test_a_port_taken_at_start_goes_back_without_touching_the_database(self) -> None:
        engine = FakeEngine(container())
        original = engine.start

        def start(ident: str) -> None:
            if engine.by_id[ident]["Image"] != "sha256:old" and not engine.by_id[ident].get(
                "helper"
            ):
                raise upgrade.UpgradeError("port is already allocated")
            original(ident)

        engine.start = start  # type: ignore[method-assign]
        with self.assertRaisesRegex(upgrade.UpgradeError, "Nothing changed"):
            self.run_upgrade(engine)
        self.assertNotIn("create restore", engine.calls)
        self.assertEqual(engine.calls[-1], "start classifyre")

    def test_no_backup_no_change(self) -> None:
        engine = FakeEngine(container())
        engine.fail["run backup"] = "Not enough free disk space"
        with self.assertRaisesRegex(upgrade.UpgradeError, "Nothing changed"):
            self.run_upgrade(engine, backup=True)
        self.assertNotIn("rename classifyre classifyre-previous", engine.calls)
        self.assertEqual(engine.calls[-1], "start classifyre")

    def test_without_a_backup_a_failed_new_version_is_left_in_place(self) -> None:
        engine = FakeEngine(container())
        engine.new_version_starts = False
        with self.assertRaisesRegex(upgrade.UpgradeError, "No database copy was made"):
            self.run_upgrade(engine)
        self.assertIn("classifyre-previous", [upgrade.name_of(c) for c in engine.by_id.values()])

    def test_without_a_backup_a_timeout_leaves_running_container_alone(self) -> None:
        engine = FakeEngine(container())
        engine.exec_ok = lambda _ident, _script: False  # type: ignore[method-assign]
        with self.assertRaisesRegex(upgrade.UpgradeError, "left running so database migrations"):
            self.run_upgrade(engine)
        self.assertNotIn("stop classifyre-previous", engine.calls)
        current = next(c for c in engine.by_id.values() if upgrade.name_of(c) == "classifyre")
        self.assertTrue(current["State"]["Running"])
        self.assertIn("classifyre-previous", [upgrade.name_of(c) for c in engine.by_id.values()])

    def test_an_external_database_updates_in_place_by_default(self) -> None:
        engine = FakeEngine(container(env=["DATABASE_URL=postgresql://db/x"]))
        out = self.run_upgrade(engine)
        self.assertEqual(
            engine.calls,
            [
                "stop classifyre",
                "rename classifyre classifyre-previous",
                "create classifyre",
                "start classifyre",
                "remove classifyre-previous",
            ],
        )
        self.assertIn("0.9.10 is ready at http://localhost:3000", out)

    def test_an_external_database_refuses_explicit_backup(self) -> None:
        engine = FakeEngine(container(env=["DATABASE_URL=postgresql://db/x"]))
        with self.assertRaisesRegex(upgrade.UpgradeError, "without --backup"):
            self.run_upgrade(engine, backup=True)
        self.assertEqual(engine.calls, [])

    def test_recover_explains_how_to_proceed_when_replacement_is_not_ready(self) -> None:
        old = container("classifyre-previous", running=False)
        broken = container("classifyre", ident="b" * 64, image="sha256:new", running=False)
        engine = FakeEngine(old, broken)
        with self.assertRaisesRegex(upgrade.UpgradeError, "docker rm classifyre-previous"):
            self.run_upgrade(engine)

    def test_cli_backup_flags(self) -> None:
        def run_main(argv: list[str]) -> tuple[int, str, list[str]]:
            engine = FakeEngine(container(), {**OWN, "Name": "/upgrader"})
            out = io.StringIO()
            with (
                mock.patch.object(upgrade.os.path, "exists", return_value=True),
                mock.patch.object(upgrade, "Engine", return_value=engine),
                mock.patch.object(upgrade.socket, "gethostname", return_value=OWN["Id"]),
                mock.patch.object(
                    upgrade,
                    "open",
                    mock.mock_open(read_data='{"version": "0.9.10"}'),
                ),
                contextlib.redirect_stdout(out),
            ):
                code = upgrade.main(argv)
            return code, out.getvalue(), engine.calls

        code, out, calls = run_main(["--dry-run"])
        self.assertEqual(code, 0)
        self.assertIn("Database backup: off", out)
        self.assertEqual(calls, [])

        code, out, calls = run_main(["--dry-run", "--no-backup"])
        self.assertEqual(code, 0)
        self.assertIn("Database backup: off", out)
        self.assertEqual(calls, [])

        code, out, calls = run_main(["--dry-run", "--backup"])
        self.assertEqual(code, 0)
        self.assertIn("Database backup: on", out)
        self.assertEqual(calls, [])

    def test_never_goes_backwards(self) -> None:
        engine = FakeEngine(container())
        engine.version = "0.10.0"
        with self.assertRaisesRegex(upgrade.UpgradeError, "newer than this image"):
            self.run_upgrade(engine)
        self.assertEqual(engine.calls, [])

    def test_asks_which_when_there_are_several(self) -> None:
        engine = FakeEngine(container(), container("second", ident="b" * 64))
        with self.assertRaisesRegex(upgrade.UpgradeError, "classifyre, second"):
            self.run_upgrade(engine)

    def test_finishes_the_way_back_of_a_killed_update(self) -> None:
        engine = FakeEngine(container("classifyre-previous", running=False))
        self.run_upgrade(engine)
        self.assertEqual(engine.calls[0], "rename classifyre-previous classifyre")

    def test_dry_run_changes_nothing(self) -> None:
        engine = FakeEngine(container("classifyre-previous", running=False))
        upgrader = upgrade.Upgrader(engine, OWN, "0.9.10")
        with self.assertRaises(upgrade.UpgradeError):
            upgrader.find(None, dry_run=True)
        self.assertEqual(engine.calls, [])

    def to_19(self) -> Any:
        return mock.patch.dict(upgrade.os.environ, {"PG_MAJOR": "19"})

    def test_postgres_major_upgrade_runs_helper_after_stopping(self) -> None:
        engine = FakeEngine(container())
        with self.to_19():
            out = self.run_upgrade(engine, pg_upgrade_mode="link")
        self.assertEqual(
            engine.calls,
            [
                # Before stopping: a pull that fails or takes long costs no downtime.
                "pull classifyre/postgres-upgrade:0.9.10",
                "stop classifyre",
                "create pg-upgrade",
                "start pg-upgrade",
                "rename classifyre classifyre-previous",
                "create classifyre",
                "start classifyre",
                "remove classifyre-previous",
            ],
        )
        self.assertIn("Upgrading PostgreSQL 18 -> 19 (link mode)", out)
        # PostgreSQL only opens files of its own user, whose number differs
        # between the two images.
        self.assertEqual(engine.bodies["pg-upgrade"]["User"], "101:104")

    def test_without_the_upgrade_image_nothing_is_stopped(self) -> None:
        engine = FakeEngine(container())
        engine.fail["pull classifyre/postgres-upgrade:0.9.10"] = "no such image"
        with self.to_19(), self.assertRaisesRegex(upgrade.UpgradeError, "no such image"):
            self.run_upgrade(engine)
        self.assertNotIn("stop classifyre", engine.calls)

    def test_a_port_taken_after_a_major_upgrade_puts_the_old_database_back(self) -> None:
        for mode in ("copy", "link"):
            engine = FakeEngine(container())
            engine.fail["create classifyre"] = "port is already allocated"
            with self.to_19(), self.assertRaisesRegex(upgrade.UpgradeError, "Nothing changed"):
                self.run_upgrade(engine, pg_upgrade_mode=mode)
            self.assertLess(
                engine.calls.index("start pg-undo"), engine.calls.index("start classifyre"), mode
            )
            self.assertEqual(engine.calls[-1], "start classifyre")

    def test_a_new_version_that_dies_after_a_copy_goes_back_without_a_backup(self) -> None:
        for restarts in (False, True):
            with self.subTest(restarts=restarts):
                engine = FakeEngine(container())
                engine.new_version_starts = False
                engine.restarts_dead_version = restarts
                with self.to_19(), self.assertRaisesRegex(upgrade.UpgradeError, "Nothing changed"):
                    self.run_upgrade(engine)
                self.assertEqual(
                    engine.calls[-6:],
                    [
                        "stop classifyre",
                        "remove classifyre",
                        "create pg-undo",
                        "start pg-undo",
                        "rename classifyre-previous classifyre",
                        "start classifyre",
                    ],
                )

    def test_a_new_version_that_hangs_after_a_copy_goes_back_too(self) -> None:
        engine = FakeEngine(container())
        engine.exec_ok = lambda _ident, _script: False  # type: ignore[method-assign]
        with self.to_19(), self.assertRaisesRegex(upgrade.UpgradeError, "Nothing changed"):
            self.run_upgrade(engine)
        self.assertIn("start pg-undo", engine.calls)
        self.assertEqual(engine.calls[-1], "start classifyre")

    def test_a_new_version_that_dies_after_a_link_is_left_in_place(self) -> None:
        engine = FakeEngine(container())
        engine.new_version_starts = False
        with (
            self.to_19(),
            self.assertRaisesRegex(upgrade.UpgradeError, "No database copy was made"),
        ):
            self.run_upgrade(engine, pg_upgrade_mode="link")
        self.assertNotIn("create pg-undo", engine.calls)

    def test_a_backup_is_what_brings_a_link_back(self) -> None:
        engine = FakeEngine(container())
        engine.new_version_starts = False
        with self.to_19(), self.assertRaisesRegex(upgrade.UpgradeError, "Nothing changed"):
            self.run_upgrade(engine, pg_upgrade_mode="link", backup=True)
        self.assertIn("start restore", engine.calls)
        self.assertNotIn("create pg-undo", engine.calls)

    def test_the_old_version_is_not_started_on_a_database_that_could_not_go_back(self) -> None:
        engine = FakeEngine(container())
        engine.fail["create classifyre"] = "port is already allocated"
        engine.fail["run pg-undo"] = "disk error"
        with self.to_19(), self.assertRaisesRegex(upgrade.UpgradeError, "Going back failed too"):
            self.run_upgrade(engine)
        self.assertNotIn("start classifyre", engine.calls)

    def test_an_interrupted_major_upgrade_is_finished_by_the_next_run(self) -> None:
        engine = FakeEngine(container(running=False))
        engine.pg_version = None
        engine.pg_state = "PHASE=install\nOLD_MAJOR=18\n"
        with self.to_19():
            self.run_upgrade(engine)
        self.assertIn("start pg-upgrade", engine.calls)

    def test_an_interrupted_major_upgrade_needs_the_version_that_began_it(self) -> None:
        engine = FakeEngine(container(running=False))
        engine.pg_version = None
        engine.pg_state = "PHASE=install\nOLD_MAJOR=18\n"
        with self.assertRaisesRegex(upgrade.UpgradeError, "interrupted"):
            self.run_upgrade(engine)
        self.assertEqual(engine.calls, [])

    def test_postgres_major_downgrade_is_refused(self) -> None:
        engine = FakeEngine(container())
        engine.pg_version = "19"
        with self.assertRaisesRegex(upgrade.UpgradeError, "Downgrading is not supported"):
            self.run_upgrade(engine)
        self.assertEqual(engine.calls, [])

    def test_failed_postgres_major_upgrade_restarts_old_container(self) -> None:
        engine = FakeEngine(container())
        engine.pg_version = "18"
        engine.fail["run pg-upgrade"] = "Not enough free disk space"
        with (
            mock.patch.dict(upgrade.os.environ, {"PG_MAJOR": "19"}),
            self.assertRaisesRegex(upgrade.UpgradeError, "Nothing changed"),
        ):
            self.run_upgrade(engine)
        self.assertNotIn("rename classifyre classifyre-previous", engine.calls)
        # Killed half way or stopped by itself: the undo knows which.
        self.assertIn("start pg-undo", engine.calls)
        self.assertEqual(engine.calls[-1], "start classifyre")


if __name__ == "__main__":
    unittest.main()
