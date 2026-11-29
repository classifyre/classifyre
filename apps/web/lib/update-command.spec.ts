import { deploymentInfo } from "./deployment-info";
import { updateCommand } from "./update-command";

describe("how to update", () => {
  it("is one command for every Docker install, whatever it was started with", () => {
    const docker = deploymentInfo({ CLASSIFYRE_ALLINONE: "1" });
    expect(updateCommand(docker, "v0.9.10")).toBe(
      "docker run --rm --pull always -v /var/run/docker.sock:/var/run/docker.sock classifyre/all-in-one:0.9.10 upgrade",
    );
  });

  it("names the Helm release and moves pinned image tags", () => {
    const cluster = deploymentInfo({
      KUBERNETES_SERVICE_HOST: "10.0.0.1",
      CLASSIFYRE_HELM_RELEASE: "gov",
      CLASSIFYRE_HELM_NAMESPACE: "data",
      CLASSIFYRE_HELM_PINNED_TAGS: "api.image.tag,frontend.image.tag",
    });
    expect(updateCommand(cluster, "v0.9.10")).toBe(
      "helm upgrade gov oci://registry-1.docker.io/classifyre/classifyre-core --version 0.9.10 -n data --reset-then-reuse-values --set api.image.tag=0.9.10 --set frontend.image.tag=0.9.10",
    );
  });

  it("leaves placeholders for a chart that does not say who it is", () => {
    const cluster = deploymentInfo({ KUBERNETES_SERVICE_HOST: "10.0.0.1" });
    expect(updateCommand(cluster, "0.9.10")).toContain(
      "helm upgrade <release>",
    );
    expect(updateCommand(cluster, "0.9.10")).toContain("-n <namespace>");
  });

  it("offers no command for another kind of install or an odd tag", () => {
    expect(updateCommand(deploymentInfo({}), "v0.9.10")).toBeNull();
    expect(updateCommand({ kind: "docker" }, "v1; rm -rf /")).toBeNull();
  });
});
