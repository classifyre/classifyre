#!/usr/bin/env python3
"""Updates a Classifyre all-in-one container to the version of this image.

    docker run --rm --pull always -v /var/run/docker.sock:/var/run/docker.sock \\
        classifyre/all-in-one:<version> upgrade [container] [--dry-run] [--backup]

It runs from the *new* image, so every older install can use it. Through the
Docker socket it reads how the existing container was started (ports, volumes,
`-e` settings, restart policy, limits, networks), stops it cleanly, and starts
the new version in place on the same volumes.

By default it does not copy the database first, so large instances update
quickly without needing extra disk space for a full archive. Pass `--backup`
on small instances to copy `PGDATA` first and restore it automatically if the
new version does not come up. When the new version fails before starting, the
old container is always restored automatically.

Settings are read from Docker rather than asked for: nobody remembers the
flags of a `docker run` from months ago, and a forgotten `-v` is how data
gets lost.

Standard library only; it talks to the Docker Engine API itself, so the image
needs no Docker client.
"""

from __future__ import annotations

import argparse
import copy
import http.client
import io
import json
import os
import signal
import socket
import sys
import tarfile
import time
import urllib.parse
from datetime import datetime, timezone
from typing import Any

SOCKET_PATH = "/var/run/docker.sock"
OWN_PACKAGE_JSON = "/app/api/package.json"
DATA_DIR = "/var/lib/classifyre"
BACKUP_DIR = f"{DATA_DIR}/backups"
DEFAULT_PGDATA = "/var/lib/postgresql/data"
# Left in PGDATA by pg-major-upgrade.sh while it is at work.
PG_STATE_FILE = ".pg-upgrade-state"
BACKUPS_KEPT = 2
PREVIOUS_SUFFIX = "-previous"
HELPER_LABEL = "com.classifyre.upgrade-helper"
SOCKET_FLAG = f"-v {SOCKET_PATH}:{SOCKET_PATH}"
READY_COMMAND = (
    'test -f "${CLASSIFYRE_READY_FILE:-/run/classifyre/bootstrap.ready}"'
    ' && curl -fsS -m 5 -o /dev/null "http://127.0.0.1:${PORT_HTTP:-3000}/api/ping"'
)


class UpgradeError(Exception):
    """Something the person running the upgrade has to read."""


class Interrupted(BaseException):
    """Ctrl-C or `docker stop` on the upgrader itself."""


def say(message: str = "") -> None:
    print(message, flush=True)


# ── Docker Engine API ─────────────────────────────────────────────────────────


class _UnixConnection(http.client.HTTPConnection):
    def __init__(self, path: str, timeout: float) -> None:
        super().__init__("localhost", timeout=timeout)
        self._path = path

    def connect(self) -> None:
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(self._path)


class Engine:
    def __init__(self, path: str = SOCKET_PATH) -> None:
        self.path = path
        self.prefix = ""
        self.prefix = "/v" + self.json("GET", "/version")["ApiVersion"]

    def request(
        self,
        method: str,
        url: str,
        body: Any = None,
        query: dict[str, Any] | None = None,
        ok: tuple[int, ...] = (200, 201, 204),
        timeout: float = 3600,
    ) -> tuple[int, bytes]:
        if query:
            url += "?" + urllib.parse.urlencode(query)
        connection = _UnixConnection(self.path, timeout)
        try:
            payload = None if body is None else json.dumps(body)
            headers = {} if payload is None else {"Content-Type": "application/json"}
            connection.request(method, self.prefix + url, body=payload, headers=headers)
            response = connection.getresponse()
            data = response.read()
        finally:
            connection.close()
        if response.status not in ok:
            try:
                message = json.loads(data)["message"]
            except (ValueError, KeyError, TypeError):
                message = data.decode(errors="replace")
            raise UpgradeError(f"Docker refused {method} {url}: {message}")
        return response.status, data

    def json(self, method: str, url: str, **kwargs: Any) -> Any:
        _, data = self.request(method, url, **kwargs)
        return json.loads(data) if data else None

    # Containers and images

    def containers(self) -> list[dict[str, Any]]:
        return self.json("GET", "/containers/json", query={"all": 1})

    def inspect(self, container: str) -> dict[str, Any] | None:
        status, data = self.request("GET", f"/containers/{container}/json", ok=(200, 404))
        return json.loads(data) if status == 200 else None

    def image_config(self, image: str) -> dict[str, Any]:
        status, data = self.request("GET", f"/images/{image}/json", ok=(200, 404))
        if status == 404:
            raise UpgradeError(
                "The image of the existing container is gone, so its own settings cannot be "
                "told apart from yours. Update by hand: "
                "https://docs.classifyre.com/deployment/docker/#update-by-hand"
            )
        return json.loads(data).get("Config") or {}

    def ensure_image(self, image: str) -> None:
        """Pulls an image; one that is already here will do when that fails."""
        reason = ""
        try:
            _, data = self.request("POST", "/images/create", query={"fromImage": image}, ok=(200,))
            # A pull that fails half way still answers 200, with the error last.
            last = json.loads(data.strip().rsplit(b"\n", 1)[-1] or b"{}")
            reason = last.get("error", "")
        except (UpgradeError, ValueError) as error:
            reason = str(error)
        path = f"/images/{urllib.parse.quote(image, safe='')}/json"
        if self.request("GET", path, ok=(200, 404))[0] != 200:
            raise UpgradeError(
                f"The image {image} cannot be pulled{': ' + reason if reason else ''}. "
                "Name another one with --pg-upgrade-image."
            )

    def create(self, name: str | None, body: dict[str, Any]) -> str:
        query = {"name": name} if name else None
        return self.json("POST", "/containers/create", body=body, query=query)["Id"]

    def start(self, container: str) -> None:
        self.request("POST", f"/containers/{container}/start", ok=(204, 304))

    def stop(self, container: str, seconds: int = 120) -> None:
        self.request("POST", f"/containers/{container}/stop", query={"t": seconds}, ok=(204, 304))

    def rename(self, container: str, name: str) -> None:
        self.request("POST", f"/containers/{container}/rename", query={"name": name})

    def remove(self, container: str) -> None:
        # Never `v=1`: that deletes a container's anonymous volumes, which for
        # somebody who ran without `-v` is the whole database.
        self.request("DELETE", f"/containers/{container}", query={"force": 1}, ok=(204, 404))

    def set_restart_policy(self, container: str, policy: dict[str, Any]) -> None:
        self.request("POST", f"/containers/{container}/update", body={"RestartPolicy": policy})

    def connect_network(self, network: str, container: str, endpoint: dict[str, Any]) -> None:
        self.request(
            "POST",
            f"/networks/{urllib.parse.quote(network, safe='')}/connect",
            body={"Container": container, "EndpointConfig": endpoint},
        )

    def wait(self, container: str) -> int:
        return self.json("POST", f"/containers/{container}/wait", timeout=24 * 3600)["StatusCode"]

    def logs(self, container: str, tail: int = 40) -> str:
        _, data = self.request(
            "GET",
            f"/containers/{container}/logs",
            query={"stdout": 1, "stderr": 1, "tail": tail},
        )
        return demultiplex(data)

    def owner(self, container: str, path: str) -> str | None:
        """`uid:gid` of a file in a container. Never ask for a folder: Docker
        answers with everything in it."""
        status, data = self.request(
            "GET", f"/containers/{container}/archive", query={"path": path}, ok=(200, 404)
        )
        if status == 404:
            return None
        with tarfile.open(fileobj=io.BytesIO(data)) as archive:
            member = archive.next()
            return f"{member.uid}:{member.gid}" if member else None

    def read_file(self, container: str, path: str) -> bytes | None:
        """A file out of a container, running or not."""
        status, data = self.request(
            "GET", f"/containers/{container}/archive", query={"path": path}, ok=(200, 404)
        )
        if status == 404:
            return None
        with tarfile.open(fileobj=io.BytesIO(data)) as archive:
            for member in archive:
                handle = archive.extractfile(member)
                if handle:
                    return handle.read()
        return None

    def exec_ok(self, container: str, script: str) -> bool:
        exec_id = self.json(
            "POST",
            f"/containers/{container}/exec",
            body={"Cmd": ["sh", "-c", script], "AttachStdout": True, "AttachStderr": True},
        )["Id"]
        self.request(
            "POST", f"/exec/{exec_id}/start", body={"Detach": False, "Tty": False}, timeout=30
        )
        return self.json("GET", f"/exec/{exec_id}/json")["ExitCode"] == 0


def demultiplex(data: bytes) -> str:
    """Docker frames non-TTY output: 8 header bytes, the last 4 the length."""
    if len(data) < 8 or data[0] not in (0, 1, 2) or data[1:4] != b"\0\0\0":
        return data.decode(errors="replace")
    out, offset = [], 0
    while offset + 8 <= len(data):
        size = int.from_bytes(data[offset + 4 : offset + 8], "big")
        out.append(data[offset + 8 : offset + 8 + size])
        offset += 8 + size
    return b"".join(out).decode(errors="replace")


# ── Reading the existing container ────────────────────────────────────────────


def name_of(container: dict[str, Any]) -> str:
    return container["Name"].lstrip("/")


def env_of(container: dict[str, Any]) -> dict[str, str]:
    pairs = (entry.partition("=") for entry in container["Config"].get("Env") or [])
    return {key: value for key, _, value in pairs}


def is_classifyre(container: dict[str, Any]) -> bool:
    """By what is inside, not by image name: once `latest` moves on, Docker
    shows the old container's image as a bare digest."""
    config = container["Config"]
    command = config.get("Cmd") or []
    return (
        env_of(container).get("CLASSIFYRE_ALLINONE") == "1"
        and command[:1] != ["upgrade"]
        and HELPER_LABEL not in (config.get("Labels") or {})
    )


def parse_version(version: str) -> tuple[int, int, int]:
    core = version.strip().lstrip("v").split("-")[0].split("+")[0]
    parts = [int(part) if part.isdigit() else 0 for part in core.split(".")]
    major, minor, patch = (parts + [0, 0, 0])[:3]
    return major, minor, patch


def bind_target(bind: str) -> str:
    """`source:target[:options]`, where a Windows source holds a colon too."""
    return next(part for part in reversed(bind.split(":")) if part.startswith("/"))


def mount_covering(container: dict[str, Any], path: str) -> dict[str, Any] | None:
    for mount in container.get("Mounts") or []:
        target = mount["Destination"].rstrip("/")
        if path == target or path.startswith(target + "/"):
            return mount
    return None


def blockers(container: dict[str, Any]) -> str | None:
    """Why this container must not be replaced, if it must not."""
    name = name_of(container)
    labels = container["Config"].get("Labels") or {}
    if "com.docker.compose.project" in labels:
        return (
            f"{name} is managed by Docker Compose. Update it there: change the image tag "
            "in your compose file, then run `docker compose pull && docker compose up -d`."
        )
    if "com.docker.swarm.service.name" in labels:
        return f"{name} is a Swarm service: update the service's image instead."
    if container["HostConfig"].get("AutoRemove"):
        return (
            f"{name} was started with --rm, so stopping it would delete it, and with it any "
            "volume Docker named for you. Back up first, then start it again without --rm: "
            "https://docs.classifyre.com/deployment/docker/#back-up"
        )
    env = env_of(container)
    paths = [DATA_DIR]
    if not env.get("DATABASE_URL"):
        paths.append(env.get("PGDATA") or DEFAULT_PGDATA)
    for path in paths:
        if not mount_covering(container, path):
            return (
                f"{name} keeps {path} inside the container, not on a volume, so replacing it "
                "would delete that data. Back it up and move it to a volume first: "
                "https://docs.classifyre.com/deployment/docker/#back-up"
            )
    return None


def create_body(
    old: dict[str, Any], old_image: dict[str, Any], image: str
) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    """The new container: what the person chose, on the new image's defaults.

    Docker's record of a container mixes both, so everything equal to what the
    old image already said is left out; otherwise an old default would override
    the new image's. Returns the create request and the extra networks to
    connect afterwards.
    """
    config = old["Config"]
    host = copy.deepcopy(old["HostConfig"])
    body: dict[str, Any] = {"Image": image}

    image_env = set(old_image.get("Env") or [])
    env = [entry for entry in config.get("Env") or [] if entry not in image_env]
    if env:
        body["Env"] = env

    image_labels = old_image.get("Labels") or {}
    body["Labels"] = {
        key: value
        for key, value in (config.get("Labels") or {}).items()
        if image_labels.get(key) != value
    }

    for key in ("Cmd", "Entrypoint", "User", "WorkingDir", "StopSignal", "Healthcheck"):
        if config.get(key) and config.get(key) != old_image.get(key):
            body[key] = config[key]
    for key in ("Domainname", "Tty", "OpenStdin", "StopTimeout"):
        if config.get(key):
            body[key] = config[key]

    mode = host.get("NetworkMode") or "default"
    shares_network = mode == "host" or mode.startswith("container:")
    if config.get("Hostname") and config["Hostname"] != old["Id"][:12] and not shares_network:
        body["Hostname"] = config["Hostname"]
    if not shares_network:
        ports = dict(config.get("ExposedPorts") or {})
        ports.update({port: {} for port in host.get("PortBindings") or {}})
        if ports:
            body["ExposedPorts"] = ports

    # Volumes Docker named itself (no `-v`) appear only in the container's
    # mounts. Without naming them here the new container gets empty ones.
    covered = {bind_target(bind) for bind in host.get("Binds") or []}
    covered |= {mount["Target"] for mount in host.get("Mounts") or []}
    for mount in old.get("Mounts") or []:
        if mount["Type"] == "volume" and mount["Destination"] not in covered:
            host["Mounts"] = (host.get("Mounts") or []) + [
                {
                    "Type": "volume",
                    "Source": mount["Name"],
                    "Target": mount["Destination"],
                    "ReadOnly": not mount.get("RW", True),
                }
            ]
    body["HostConfig"] = host

    extra: dict[str, dict[str, Any]] = {}
    if not shares_network and mode != "none":
        primary = "bridge" if mode == "default" else mode
        for network, settings in (old.get("NetworkSettings", {}).get("Networks") or {}).items():
            endpoint: dict[str, Any] = {}
            aliases = [a for a in settings.get("Aliases") or [] if a != old["Id"][:12]]
            if aliases and network != "bridge":
                endpoint["Aliases"] = aliases
            if settings.get("IPAMConfig"):
                endpoint["IPAMConfig"] = settings["IPAMConfig"]
            if network == primary or settings.get("NetworkID") == primary:
                if primary != "bridge":
                    body["NetworkingConfig"] = {"EndpointsConfig": {network: endpoint}}
            else:
                extra[network] = endpoint
    return body, extra


def describe(old: dict[str, Any], body: dict[str, Any]) -> list[str]:
    """What is carried over, in the words of `docker run`. No values of
    environment variables: they hold passwords."""
    lines = []
    for port, bindings in sorted((old["HostConfig"].get("PortBindings") or {}).items()):
        for binding in bindings or []:
            address = f"{binding['HostIp']}:" if binding.get("HostIp") else ""
            lines.append(f"-p {address}{binding.get('HostPort') or '?'}:{port.split('/')[0]}")
    # A `-v` is shown as it was typed (Docker Desktop rewrites the host path in
    # the mount itself); what has no `-v` is shown from the mount.
    typed = {bind_target(bind): bind for bind in old["HostConfig"].get("Binds") or []}
    for mount in old.get("Mounts") or []:
        target = mount["Destination"]
        if target in typed:
            lines.append(f"-v {typed[target]}")
            continue
        source = mount.get("Name") if mount["Type"] == "volume" else mount.get("Source")
        read_only = "" if mount.get("RW", True) else ":ro"
        unnamed = mount["Type"] == "volume" and len(source or "") >= 60
        note = "  (a volume Docker named itself)" if unnamed else ""
        lines.append(f"-v {source}:{target}{read_only}{note}")
    lines += [f"-e {entry.partition('=')[0]}=…" for entry in body.get("Env") or []]
    host = old["HostConfig"]
    if host.get("ShmSize"):
        lines.append(f"--shm-size={host['ShmSize'] // (1024 * 1024)}m")
    if host.get("Memory"):
        lines.append(f"--memory={host['Memory'] // (1024 * 1024)}m")
    restart = (host.get("RestartPolicy") or {}).get("Name")
    if restart and restart != "no":
        lines.append(f"--restart={restart}")
    if host.get("NetworkMode") not in (None, "", "default", "bridge"):
        lines.append(f"--network={host['NetworkMode']}")
    return lines


def app_url(container: dict[str, Any]) -> str:
    env = env_of(container)
    if env.get("CLASSIFYRE_URL"):
        return env["CLASSIFYRE_URL"]
    inside = f"{env.get('PORT_HTTP') or 3000}/tcp"
    bindings = (container["HostConfig"].get("PortBindings") or {}).get(inside) or []
    return f"http://localhost:{bindings[0]['HostPort']}" if bindings else "http://localhost:3000"


def default_pg_upgrade_image(all_in_one_image: str) -> str:
    """Derives `<repo-prefix>/postgres-upgrade:<tag>` from the all-in-one image ref."""
    ref = all_in_one_image.split("@", 1)[0]
    if ":" in ref.rsplit("/", 1)[-1]:
        name, tag = ref.rsplit(":", 1)
    else:
        name, tag = ref, "latest"
    prefix = name.rsplit("/", 1)[0] if "/" in name else "classifyre"
    return f"{prefix}/postgres-upgrade:{tag}"


# ── The upgrade ───────────────────────────────────────────────────────────────


class Upgrader:
    def __init__(
        self,
        engine: Engine,
        own: dict[str, Any],
        version: str,
        *,
        backup: bool = False,
        pg_upgrade_mode: str = "copy",
        pg_upgrade_image: str | None = None,
        timeout_minutes: float = 30,
        poll_seconds: float = 3,
    ) -> None:
        self.engine = engine
        self.own = own
        self.image = own["Config"]["Image"]
        self.image_id = own["Image"]
        self.version = version
        self.backup = backup
        self.pg_upgrade_mode = pg_upgrade_mode
        self.pg_upgrade_image = pg_upgrade_image or default_pg_upgrade_image(self.image)
        self.pg_major_upgrade: tuple[int, int] | None = None
        self.timeout = timeout_minutes * 60
        self.poll = poll_seconds

    # Finding the container

    def find(self, wanted: str | None, *, dry_run: bool = False) -> dict[str, Any]:
        found = []
        for summary in self.engine.containers():
            if summary["Id"] == self.own["Id"]:
                continue
            container = self.engine.inspect(summary["Id"])
            if container and is_classifyre(container):
                found.append(container)
        if not dry_run:
            self.recover(found)
        current = [c for c in found if not name_of(c).endswith(PREVIOUS_SUFFIX)]
        if wanted:
            for container in current:
                if name_of(container) == wanted or container["Id"].startswith(wanted):
                    return container
            raise UpgradeError(f"There is no Classifyre container called {wanted}.")
        if not current:
            raise UpgradeError(
                "There is no Classifyre container on this Docker. For a first install see "
                "https://docs.classifyre.com/deployment/docker/"
            )
        if len(current) > 1:
            names = ", ".join(sorted(name_of(c) for c in current))
            raise UpgradeError(
                f"There are several Classifyre containers ({names}). Say which one: add its "
                "name after `upgrade`."
            )
        return current[0]

    def recover(self, found: list[dict[str, Any]]) -> None:
        """Puts right what an upgrade that was killed half way left behind."""
        by_name = {name_of(c): c for c in found}
        for name, previous in list(by_name.items()):
            if not name.endswith(PREVIOUS_SUFFIX):
                continue
            original = name[: -len(PREVIOUS_SUFFIX)]
            replacement = by_name.get(original)
            if not replacement:
                say(f"An earlier update stopped half way: renaming {name} back to {original}.")
                self.engine.rename(previous["Id"], original)
                previous["Name"] = "/" + original
            elif replacement["State"].get("Status") == "created":
                say(f"An earlier update stopped before starting {original}: going back to {name}.")
                self.engine.remove(replacement["Id"])
                found.remove(replacement)
                self.engine.rename(previous["Id"], original)
                previous["Name"] = "/" + original
            elif self.ready(replacement["Id"]):
                say(f"Removing {name}, left over from an earlier update (its data stays).")
                self.engine.remove(previous["Id"])
                found.remove(previous)
            else:
                raise UpgradeError(
                    f"An earlier update left both {original} (not ready) and {name} (the old "
                    f"container). If {original} is still starting, wait until it is ready "
                    f"(`docker logs -f {original}`). To retry or move to a newer version, "
                    f"remove {name} (`docker rm {name}`) and run `upgrade` again. To go back, "
                    "restore a backup first: "
                    "https://docs.classifyre.com/deployment/docker/#go-back-to-the-previous-version"
                )

    # Steps

    def check(self, old: dict[str, Any]) -> str | None:
        """The version running now; None when there is nothing to do."""
        reason = blockers(old)
        if reason:
            raise UpgradeError(reason)
        package = self.engine.read_file(old["Id"], OWN_PACKAGE_JSON)
        current = json.loads(package)["version"] if package else "unknown"
        if old["Image"] == self.image_id:
            return None
        if package and parse_version(current) > parse_version(self.version):
            raise UpgradeError(
                f"{name_of(old)} runs {current}, newer than this image ({self.version}). "
                "Going back is not an update: the database only moves forward."
            )
        env = env_of(old)
        external = bool(env.get("DATABASE_URL"))
        if external and self.backup:
            raise UpgradeError(
                "This install uses your own PostgreSQL (DATABASE_URL), which cannot be copied "
                "from here. Back it up with your own PostgreSQL tools, then run the same "
                "command without --backup."
            )
        self.pg_major_upgrade = None
        if not external:
            pgdata = env.get("PGDATA") or DEFAULT_PGDATA
            data = self.engine.read_file(old["Id"], f"{pgdata}/PG_VERSION")
            mine = os.environ.get("PG_MAJOR")
            # Killed while files changed places, there may be no PG_VERSION.
            # pg-major-upgrade.sh goes on where it stopped.
            state = self.engine.read_file(old["Id"], f"{pgdata}/{PG_STATE_FILE}")
            if state and mine:
                fields = dict(
                    line.split("=", 1) for line in state.decode().splitlines() if "=" in line
                )
                began = fields.get("OLD_MAJOR", "")
                if not began.isdigit() or began == mine:
                    raise UpgradeError(
                        f"An upgrade of PostgreSQL {began or '(unknown)'} in {name_of(old)} was "
                        "interrupted. Your data is on its volume; run `upgrade` from the version "
                        "that began it, and it will be finished."
                    )
                self.pg_major_upgrade = (int(began), int(mine))
                return current
            if data and mine:
                found_str = data.decode().strip()
                if found_str != mine:
                    if not (found_str.isdigit() and mine.isdigit()):
                        raise UpgradeError(
                            f"The database reports PostgreSQL version '{found_str}' and this "
                            f"image has '{mine}'. It cannot be updated automatically."
                        )
                    old_major, new_major = int(found_str), int(mine)
                    if old_major > new_major:
                        raise UpgradeError(
                            f"The database was made by PostgreSQL {old_major}, newer than this "
                            f"image's PostgreSQL {new_major}. Downgrading is not supported."
                        )
                    self.pg_major_upgrade = (old_major, new_major)
        return current

    def helper(self, old: dict[str, Any], script: str) -> None:
        """Runs a shell script over the old container's volumes."""
        pgdata = env_of(old).get("PGDATA") or DEFAULT_PGDATA
        helper = self.engine.create(
            None,
            {
                "Image": self.image_id,
                "Entrypoint": ["/bin/sh", "-c"],
                "Cmd": [script],
                "User": "0",
                "Env": [f"PGDATA={pgdata}"],
                "Labels": {HELPER_LABEL: "1"},
                "Healthcheck": {"Test": ["NONE"]},
                "HostConfig": {"VolumesFrom": [old["Id"]], "NetworkMode": "none"},
            },
        )
        try:
            self.engine.start(helper)
            if self.engine.wait(helper) != 0:
                raise UpgradeError(self.engine.logs(helper).strip() or "the copy failed")
        finally:
            self.engine.remove(helper)

    def take_backup(self, old: dict[str, Any], current: str) -> str:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
        path = f"{BACKUP_DIR}/pgdata-{current}-{stamp}.tar.gz"
        self.helper(
            old,
            f"""set -e
mkdir -p {BACKUP_DIR}
chmod 700 {BACKUP_DIR}
umask 077
used=$(du -sk "$PGDATA" | cut -f1)
free=$(df -Pk {BACKUP_DIR} | awk 'NR==2 {{print $4}}')
if [ "$free" -le $((used / 2)) ]; then
  echo "Not enough free disk space for a copy of the database: it needs about $((used / 2048)) MB, $((free / 1024)) MB are free."
  exit 1
fi
trap 'rm -f {path}.partial' EXIT
tar -C "$PGDATA" -I 'gzip -1' -cf {path}.partial .
mv {path}.partial {path}""",
        )
        return path

    def restore(self, old: dict[str, Any], path: str) -> None:
        # The archive is read through before anything is deleted.
        self.helper(
            old,
            f"""set -e
gzip -t {path}
find "$PGDATA" -mindepth 1 -delete
tar -C "$PGDATA" -xzf {path}""",
        )

    def run_pg_major_upgrade(self, old: dict[str, Any], action: str = "upgrade") -> None:
        """Converts the database volume in place with classifyre/postgres-upgrade,
        or puts the older database back (`undo`)."""
        assert self.pg_major_upgrade
        old_major, new_major = self.pg_major_upgrade
        env = env_of(old)
        pgdata = env.get("PGDATA") or DEFAULT_PGDATA
        pg_user = env.get("POSTGRES_USER") or "postgres"
        helper = self.engine.create(
            None,
            {
                "Image": self.pg_upgrade_image,
                # PostgreSQL only opens files that belong to its own user, and
                # that user's number is not the same in both images.
                "User": self.engine.owner(old["Id"], f"{pgdata}/PG_VERSION")
                or self.engine.owner(old["Id"], f"{pgdata}/{PG_STATE_FILE}")
                or "postgres",
                "Env": [
                    f"PG_UPGRADE_ACTION={action}",
                    f"PG_TARGET_MAJOR={new_major}",
                    f"PG_UPGRADE_MODE={self.pg_upgrade_mode}",
                    f"PG_INPLACE_DATA={pgdata}",
                    f"POSTGRES_USER={pg_user}",
                ],
                "Labels": {HELPER_LABEL: "1"},
                "Healthcheck": {"Test": ["NONE"]},
                "HostConfig": {"VolumesFrom": [old["Id"]], "NetworkMode": "none"},
            },
        )
        try:
            self.engine.start(helper)
            if self.engine.wait(helper) != 0:
                raise UpgradeError(
                    self.engine.logs(helper).strip()
                    or f"PostgreSQL {old_major} -> {new_major}: {action} failed"
                )
        finally:
            self.engine.remove(helper)

    def prune_backups(self, container: dict[str, Any]) -> None:
        self.helper(
            container,
            f"cd {BACKUP_DIR} 2>/dev/null || exit 0\n"
            f"ls -1t pgdata-*.tar.gz 2>/dev/null | tail -n +{BACKUPS_KEPT + 1} | xargs -r rm --",
        )

    def ready(self, container: str) -> bool:
        state = (self.engine.inspect(container) or {}).get("State") or {}
        if not state.get("Running") or state.get("Restarting"):
            return False
        try:
            return self.engine.exec_ok(container, READY_COMMAND)
        except (UpgradeError, OSError):
            return False

    def wait_until_ready(self, container: str) -> None:
        started = time.monotonic()
        reported = started
        while time.monotonic() - started < self.timeout:
            inspected = self.engine.inspect(container) or {}
            state = inspected.get("State") or {}
            if state.get("Status") in ("exited", "dead") or inspected.get("RestartCount"):
                raise UpgradeError("the new version stopped while starting")
            if self.ready(container):
                return
            if time.monotonic() - reported >= 30:
                reported = time.monotonic()
                say(
                    f"  still starting ({int(reported - started)}s); database updates can take a while"
                )
            time.sleep(self.poll)
        raise UpgradeError(f"the new version was not ready after {self.timeout / 60:g} minutes")

    def run(self, old: dict[str, Any], current: str) -> None:
        name, old_id = name_of(old), old["Id"]
        previous = name + PREVIOUS_SUFFIX
        body, networks = create_body(old, self.engine.image_config(old["Image"]), self.image)
        was_running = bool(old["State"].get("Running"))
        policy = old["HostConfig"].get("RestartPolicy") or {"Name": "no"}
        backup_path: str | None = None
        new_id: str | None = None
        pg_changed = False

        # While everything still runs: without it there is no upgrade.
        if self.pg_major_upgrade:
            self.engine.ensure_image(self.pg_upgrade_image)

        try:
            # "always" would also start the old one again if Docker restarted
            # now, beside the new one, on the same database.
            if policy.get("Name") == "always":
                self.engine.set_restart_policy(old_id, {"Name": "unless-stopped"})
            if was_running:
                say(f"Stopping {name} (running scans are interrupted)…")
                self.engine.stop(old_id)
            if self.backup:
                say("Copying the database, so this can be undone…")
                backup_path = self.take_backup(old, current)
                say(f"  saved as {backup_path}")
            if self.pg_major_upgrade:
                old_major, new_major = self.pg_major_upgrade
                say(
                    f"Upgrading PostgreSQL {old_major} -> {new_major} "
                    f"({self.pg_upgrade_mode} mode) using {self.pg_upgrade_image}…"
                )
                pg_changed = True
                self.run_pg_major_upgrade(old)
            say(f"Starting {self.version} with your settings…")
            self.engine.rename(old_id, previous)
            new_id = self.engine.create(name, body)
            for network, endpoint in networks.items():
                self.engine.connect_network(network, new_id, endpoint)
            self.engine.start(new_id)
            self.wait_until_ready(new_id)
        except BaseException as error:
            # Nothing may stop the way back.
            for sig in (signal.SIGINT, signal.SIGTERM):
                signal.signal(sig, signal.SIG_IGN)
            reason = "interrupted" if isinstance(error, Interrupted) else str(error)
            say()
            say(f"The update did not finish: {reason}")
            # Asked of Docker, not remembered: an interrupt can land between the
            # start and the next line, and only a started version can have
            # changed the database.
            found = (self.engine.inspect(new_id) or {}) if new_id else {}
            state = found.get("State")
            started = bool(state) and state.get("Status") != "created"
            if started:
                say("Last lines of the new version's log:")
                say(self.engine.logs(new_id).rstrip())
                # A major upgrade in copy mode kept the older database complete,
                # which is as good as a backup: also a version that runs and never
                # gets ready can go.
                kept = pg_changed and self.pg_upgrade_mode == "copy"
                # Docker says "running" too of a version that dies and is started
                # again by its restart policy.
                running = bool(state.get("Running")) and not found.get("RestartCount")
                if not backup_path and not kept:
                    if running:
                        raise UpgradeError(
                            f"{name} is still starting {self.version} and was left running so "
                            f"database migrations are not interrupted. Watch progress with "
                            f"`docker logs -f {name}`; once it is ready, remove {previous} "
                            f"(`docker rm {previous}`)."
                        ) from error
                    raise UpgradeError(
                        f"{name} now runs {self.version} and did not become ready. No database "
                        f"copy was made, so it was left in place; the old container is kept, "
                        f"stopped, as {previous}. See `docker logs {name}`."
                    ) from error
            restore_from = backup_path if started else None
            self.roll_back(
                old,
                new_id,
                restore_from,
                was_running,
                policy,
                undo_pg=pg_changed and not restore_from,
            )
            report = (
                ""
                if isinstance(error, Interrupted)
                else " Please report the problem at https://github.com/classifyre/classifyre/issues"
            )
            raise UpgradeError(f"Nothing changed: {name} is back on {current}.{report}") from error

        self.engine.remove(old_id)
        if self.backup:
            try:
                self.prune_backups(self.engine.inspect(new_id))
            except UpgradeError as error:
                say(f"(older backups were not tidied up: {error})")
        say()
        say(f"Classifyre {self.version} is ready at {app_url(old)}")
        if backup_path:
            say(f"The database as it was before is in {backup_path}, inside the container.")

    def roll_back(
        self,
        old: dict[str, Any],
        new_id: str | None,
        backup_path: str | None,
        was_running: bool,
        policy: dict[str, Any],
        undo_pg: bool = False,
    ) -> None:
        name, old_id = name_of(old), old["Id"]
        say("Going back…")
        try:
            if new_id:
                self.engine.stop(new_id)
                self.engine.remove(new_id)
            if backup_path:
                say("Putting the database back as it was…")
                self.restore(old, backup_path)
            if undo_pg:
                say("Putting the older PostgreSQL database back…")
                self.run_pg_major_upgrade(old, "undo")
            if (self.engine.inspect(old_id) or {}).get("Name") != "/" + name:
                self.engine.rename(old_id, name)
            if policy.get("Name") == "always":
                self.engine.set_restart_policy(old_id, policy)
            if was_running:
                self.engine.start(old_id)
        except UpgradeError as error:
            raise UpgradeError(
                f"Going back failed too: {error}\nYour data is on its volumes"
                + (f" and the earlier database is in {backup_path}" if backup_path else "")
                + ". Do not delete any volume. See "
                "https://docs.classifyre.com/deployment/docker/#go-back-to-the-previous-version"
            ) from error


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="upgrade",
        description="Update a Classifyre container to this image's version, keeping its "
        "settings and data.",
    )
    parser.add_argument("container", nargs="?", help="its name; needed only when there are several")
    parser.add_argument("--dry-run", action="store_true", help="show what would happen and stop")
    parser.add_argument(
        "--backup",
        action=argparse.BooleanOptionalAction,
        default=False,
        help="copy the database before starting the new version so a failed update can be "
        "undone automatically (slow and needs free disk space on large instances; off by default)",
    )
    parser.add_argument(
        "--pg-upgrade-mode",
        choices=("copy", "link"),
        default="copy",
        help="when the new version brings a new PostgreSQL major: 'copy' (default) keeps the older "
        "database complete, so a failed update goes back by itself, and needs free space of its "
        "size; 'link' takes seconds and little space, but only --backup or a dump of your own "
        "brings the older database back",
    )
    parser.add_argument(
        "--pg-upgrade-image",
        default=None,
        help="override the classifyre/postgres-upgrade image used for PostgreSQL major upgrades",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=30,
        metavar="MINUTES",
        help="how long the new version may take to be ready before going back (default 30)",
    )
    args = parser.parse_args(argv)

    def interrupt(*_: Any) -> None:
        raise Interrupted()

    signal.signal(signal.SIGINT, interrupt)
    signal.signal(signal.SIGTERM, interrupt)

    try:
        if not os.path.exists(SOCKET_PATH):
            raise UpgradeError(
                f"The updater needs Docker's socket. Add `{SOCKET_FLAG}` to the command:\n"
                f"  docker run --rm --pull always {SOCKET_FLAG} classifyre/all-in-one:latest upgrade"
            )
        try:
            engine = Engine()
        except (PermissionError, ConnectionError) as error:
            raise UpgradeError(f"Docker's socket cannot be used: {error}") from error
        own = engine.inspect(socket.gethostname())
        if not own:
            raise UpgradeError("Run the updater without --hostname or --network=host.")
        with open(OWN_PACKAGE_JSON, encoding="utf-8") as handle:
            version = json.load(handle)["version"]

        upgrader = Upgrader(
            engine,
            own,
            version,
            backup=args.backup,
            pg_upgrade_mode=args.pg_upgrade_mode,
            pg_upgrade_image=args.pg_upgrade_image,
            timeout_minutes=args.timeout,
        )
        old = upgrader.find(args.container, dry_run=args.dry_run)
        current = upgrader.check(old)
        if current is None:
            say(f"{name_of(old)} already runs this image ({version}). Nothing to do.")
            return 0

        body, _ = create_body(old, engine.image_config(old["Image"]), upgrader.image)
        say(f"{name_of(old)}: {current} -> {version}")
        say("Kept as they are:")
        for line in describe(old, body):
            say(f"  {line}")
        if args.backup:
            say("Database backup: on (--backup; will copy before starting).")
        else:
            say("Database backup: off (in-place update; pass --backup to copy first).")
        if upgrader.pg_major_upgrade:
            old_major, new_major = upgrader.pg_major_upgrade
            say(
                f"PostgreSQL major upgrade: {old_major} -> {new_major} "
                f"({upgrader.pg_upgrade_mode} mode via {upgrader.pg_upgrade_image}; "
                f"old cluster kept as pgdata-pg{old_major}.bak)."
            )
        if args.dry_run:
            say("Dry run: nothing was changed.")
            return 0
        upgrader.run(old, current)
        return 0
    except UpgradeError as error:
        say(str(error))
        return 1
    except Interrupted:
        say("Interrupted before anything changed.")
        return 130


if __name__ == "__main__":
    sys.exit(main())
