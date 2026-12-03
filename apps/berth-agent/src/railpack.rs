//! Railpack builds: `railpack prepare` writes a build plan, then
//! `docker buildx build` runs it through the matching Railpack frontend.

use std::collections::BTreeMap;
use std::path::Path;

pub const DEDICATED_BUILDER: &str = "berth-railpack";
pub const BUILT_IN_BUILDER: &str = "default";
const BUILDKIT_IMAGE: &str = "moby/buildkit:v0.35.1";
const FRONTEND_IMAGE: &str = "ghcr.io/railwayapp/railpack-frontend";
const CONTAINERD_STORE_MARKER: &str = "io.containerd.snapshotter";
const SETTING_PREFIX: &str = "RAILPACK_";
const SECRET_PLACEHOLDER: &str = "berth-secret";
const SECRET_ENV_PREFIX: &str = "BERTH_BUILD_SECRET_";

pub struct RailpackBuild<'a> {
    pub service_id: &'a str,
    pub spec_hash: &'a str,
    pub image: &'a str,
    pub plan: &'a Path,
    pub info: &'a Path,
    pub build_command: Option<&'a str>,
    pub start_command: Option<&'a str>,
    pub platform: Option<&'a str>,
    pub clean: bool,
    pub variables: Option<&'a BTreeMap<String, String>>,
}

impl RailpackBuild<'_> {
    /// Variables are only declared here. Their values reach the build as
    /// BuildKit secrets, so they stay out of process arguments and the plan.
    pub fn prepare_args(&self) -> Result<Vec<String>, String> {
        let mut args = strings(&["prepare", ".", "--plan-out"]);
        args.push(self.plan.display().to_string());
        args.push("--info-out".to_string());
        args.push(self.info.display().to_string());
        if let Some(command) = self.build_command {
            args.extend(strings(&["--build-cmd", command]));
        }
        if let Some(command) = self.start_command {
            args.extend(strings(&["--start-cmd", command]));
        }
        for (name, value) in self.variables() {
            if !is_variable_name(name) {
                return Err(format!("invalid build variable name: {name:?}"));
            }
            let declared = if name.starts_with(SETTING_PREFIX) {
                value.as_str()
            } else {
                SECRET_PLACEHOLDER
            };
            args.push("--env".to_string());
            args.push(format!("{name}={declared}"));
        }
        Ok(args)
    }

    pub fn buildx_args(&self, builder: &str, version: &str) -> Vec<String> {
        let mut args = strings(&["buildx", "build", "--builder", builder, "--load"]);
        args.push("--progress=plain".to_string());
        for build_arg in [
            format!("BUILDKIT_SYNTAX={FRONTEND_IMAGE}:{version}"),
            format!("cache-key={}", self.service_id),
            format!("secrets-hash={}", self.spec_hash),
        ] {
            args.push("--build-arg".to_string());
            args.push(build_arg);
        }
        if self.clean {
            args.push("--no-cache".to_string());
        }
        if let Some(platform) = self.platform {
            args.extend(strings(&["--platform", platform]));
        }
        for (index, (name, _)) in self.variables().enumerate() {
            args.push("--secret".to_string());
            args.push(format!("id={name},env={SECRET_ENV_PREFIX}{index}"));
        }
        args.push("-f".to_string());
        args.push(self.plan.display().to_string());
        args.extend(strings(&["-t", self.image, "."]));
        args
    }

    /// Environment for the `docker buildx` process. Berth picks the names, so a
    /// service variable such as `DOCKER_HOST` cannot reconfigure the client.
    pub fn secret_env(&self) -> Vec<(String, String)> {
        self.variables()
            .enumerate()
            .map(|(index, (_, value))| (format!("{SECRET_ENV_PREFIX}{index}"), value.clone()))
            .collect()
    }

    fn variables(&self) -> impl Iterator<Item = (&String, &String)> {
        self.variables.into_iter().flatten()
    }
}

pub struct Railpack;

impl Railpack {
    /// `railpack version 0.44.0` -> `v0.44.0`.
    pub fn parse_version(output: &str) -> Option<String> {
        let version = output.trim().strip_prefix("railpack version ")?;
        let starts_with_digit = version.chars().next()?.is_ascii_digit();
        starts_with_digit.then(|| format!("v{}", version.trim_start_matches('v')))
    }

    /// Railpack plans merge layers, which Docker's built-in builder only
    /// supports on the containerd image store. `driver_status` is the JSON from
    /// `docker info --format '{{json .DriverStatus}}'`.
    pub fn uses_containerd_store(driver_status: &str) -> bool {
        driver_status.contains(CONTAINERD_STORE_MARKER)
    }

    /// A BuildKit container for servers on the classic image store. Switching
    /// the store instead would hide their existing images and containers.
    pub fn create_builder_args() -> Vec<String> {
        let image = format!("image={BUILDKIT_IMAGE}");
        strings(&[
            "buildx",
            "create",
            "--name",
            DEDICATED_BUILDER,
            "--driver",
            "docker-container",
            "--driver-opt",
            &image,
        ])
    }
}

fn is_variable_name(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|first| first.is_ascii_alphabetic() || first == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn strings(values: &[&str]) -> Vec<String> {
    values.iter().map(|value| value.to_string()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;
    use std::path::Path;

    fn variables() -> BTreeMap<String, String> {
        BTreeMap::from([
            ("RAILPACK_NODE_VERSION".to_string(), "26".to_string()),
            ("VITE_API_KEY".to_string(), "s3cret value".to_string()),
        ])
    }

    fn build<'a>(variables: Option<&'a BTreeMap<String, String>>) -> RailpackBuild<'a> {
        RailpackBuild {
            service_id: "svc1",
            spec_hash: "abc123",
            image: "berth-build-svc1:abc123",
            plan: Path::new("/tmp/meta/plan.json"),
            info: Path::new("/tmp/meta/info.json"),
            build_command: Some("bun run build"),
            start_command: Some("bun run start"),
            platform: None,
            clean: false,
            variables,
        }
    }

    #[test]
    fn reads_the_installed_version_as_a_frontend_tag() {
        assert_eq!(
            Railpack::parse_version("railpack version 0.44.0\n").as_deref(),
            Some("v0.44.0")
        );
        assert_eq!(Railpack::parse_version("command not found"), None);
    }

    #[test]
    fn prepare_writes_the_plan_outside_the_build_context() {
        let args = build(None).prepare_args().unwrap().join(" ");
        assert!(args.starts_with("prepare . --plan-out "), "{args}");
        assert!(args.contains("--info-out "));
        assert!(args.contains("--build-cmd bun run build"));
        assert!(args.contains("--start-cmd bun run start"));
    }

    #[test]
    fn prepare_declares_variables_without_putting_their_values_in_argv() {
        let variables = variables();
        let args = build(Some(&variables)).prepare_args().unwrap().join(" ");
        assert!(args.contains("--env VITE_API_KEY=berth-secret"), "{args}");
        assert!(!args.contains("s3cret"));
        // Railpack reads its own settings while planning, so those stay real.
        assert!(args.contains("--env RAILPACK_NODE_VERSION=26"));
    }

    #[test]
    fn variable_names_that_could_inject_options_are_rejected() {
        for name in ["A,src=/etc/shadow", "A=B", "1A", "", "A B"] {
            let variables = BTreeMap::from([(name.to_string(), "x".to_string())]);
            assert!(build(Some(&variables)).prepare_args().is_err(), "{name:?}");
        }
    }

    #[test]
    fn buildx_runs_the_frontend_that_matches_the_installed_cli() {
        let args = build(None).buildx_args("default", "v0.44.0").join(" ");
        assert!(
            args.starts_with("buildx build --builder default --load"),
            "{args}"
        );
        assert!(args
            .contains("--build-arg BUILDKIT_SYNTAX=ghcr.io/railwayapp/railpack-frontend:v0.44.0"));
        assert!(args.contains("--build-arg cache-key=svc1"));
        assert!(args.contains("--build-arg secrets-hash=abc123"));
        assert!(args.ends_with("-t berth-build-svc1:abc123 ."), "{args}");
        assert!(!args.contains("--no-cache"));
        assert!(!args.contains("--platform"));
    }

    #[test]
    fn buildx_honours_a_clean_rebuild_and_a_target_platform() {
        let mut request = build(None);
        request.clean = true;
        request.platform = Some("linux/arm64");
        let args = request.buildx_args("default", "v0.44.0").join(" ");
        assert!(args.contains("--no-cache"));
        assert!(args.contains("--platform linux/arm64"));
    }

    #[test]
    fn secret_values_reach_buildx_through_berth_named_environment_variables() {
        let variables = BTreeMap::from([("DOCKER_HOST".to_string(), "tcp://x".to_string())]);
        let request = build(Some(&variables));
        let args = request.buildx_args("default", "v0.44.0").join(" ");
        assert!(
            args.contains("--secret id=DOCKER_HOST,env=BERTH_BUILD_SECRET_0"),
            "{args}"
        );
        assert!(!args.contains("tcp://x"));
        // A user variable must never reconfigure the docker client itself.
        assert_eq!(
            request.secret_env(),
            vec![("BERTH_BUILD_SECRET_0".to_string(), "tcp://x".to_string())]
        );
    }

    #[test]
    fn only_the_containerd_image_store_can_use_the_built_in_builder() {
        assert!(Railpack::uses_containerd_store(
            r#"[["driver-type","io.containerd.snapshotter.v1"]]"#
        ));
        assert!(!Railpack::uses_containerd_store(
            r#"[["Backing Filesystem","extfs"],["Supports d_type","true"]]"#
        ));
    }

    #[test]
    fn the_dedicated_builder_uses_a_pinned_buildkit_image() {
        let args = Railpack::create_builder_args().join(" ");
        assert!(args.contains("--name berth-railpack --driver docker-container"));
        assert!(args.contains("--driver-opt image=moby/buildkit:v"));
    }
}
