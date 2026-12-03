//! Which tool turns a Git checkout into an image.

use crate::protocol::BuilderKind;

pub const INSTALL_HINT: &str =
    "run `berth-update` on the panel server, or the agent installer again on a remote server";

#[derive(Clone, Copy, Debug)]
pub struct InstalledBuilders {
    pub railpack: bool,
    pub nixpacks: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BuildEngine {
    Dockerfile,
    Railpack,
    Nixpacks,
    /// An automatic build on a server that does not have Railpack yet.
    NixpacksFallback,
}

impl BuildEngine {
    pub fn select(
        builder: &BuilderKind,
        has_dockerfile: bool,
        installed: InstalledBuilders,
    ) -> Result<Self, String> {
        match builder {
            BuilderKind::Dockerfile => Ok(Self::Dockerfile),
            BuilderKind::Auto if has_dockerfile => Ok(Self::Dockerfile),
            BuilderKind::Auto | BuilderKind::Railpack if installed.railpack => Ok(Self::Railpack),
            BuilderKind::Auto if installed.nixpacks => Ok(Self::NixpacksFallback),
            BuilderKind::Auto | BuilderKind::Railpack => {
                Err(format!("Railpack is not installed: {INSTALL_HINT}"))
            }
            BuilderKind::Nixpacks if installed.nixpacks => Ok(Self::Nixpacks),
            BuilderKind::Nixpacks => Err(
                "Nixpacks is not installed on this server: set this service's builder to Auto or Railpack"
                    .to_string(),
            ),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::BuilderKind;

    const BOTH: InstalledBuilders = InstalledBuilders {
        railpack: true,
        nixpacks: true,
    };

    fn select(builder: BuilderKind, dockerfile: bool, installed: InstalledBuilders) -> BuildEngine {
        BuildEngine::select(&builder, dockerfile, installed).expect("engine")
    }

    #[test]
    fn auto_prefers_a_dockerfile_and_otherwise_uses_railpack() {
        assert_eq!(
            select(BuilderKind::Auto, true, BOTH),
            BuildEngine::Dockerfile
        );
        assert_eq!(
            select(BuilderKind::Auto, false, BOTH),
            BuildEngine::Railpack
        );
    }

    #[test]
    fn an_explicit_choice_wins_over_the_repository_contents() {
        assert_eq!(
            select(BuilderKind::Railpack, true, BOTH),
            BuildEngine::Railpack
        );
        assert_eq!(
            select(BuilderKind::Nixpacks, true, BOTH),
            BuildEngine::Nixpacks
        );
        assert_eq!(
            select(BuilderKind::Dockerfile, false, BOTH),
            BuildEngine::Dockerfile
        );
    }

    // A panel self-update runs the previous updater once, so a server can get
    // the new agent before Railpack is installed.
    #[test]
    fn auto_falls_back_to_nixpacks_until_railpack_is_installed() {
        let old_server = InstalledBuilders {
            railpack: false,
            nixpacks: true,
        };
        assert_eq!(
            select(BuilderKind::Auto, false, old_server),
            BuildEngine::NixpacksFallback
        );
    }

    #[test]
    fn a_missing_builder_is_an_error_that_says_how_to_fix_it() {
        let none = InstalledBuilders {
            railpack: false,
            nixpacks: false,
        };
        for builder in [BuilderKind::Auto, BuilderKind::Railpack] {
            let error = BuildEngine::select(&builder, false, none).unwrap_err();
            assert!(error.contains("agent installer"), "{error}");
        }
        let error = BuildEngine::select(&BuilderKind::Nixpacks, false, none).unwrap_err();
        assert!(error.contains("Auto"), "{error}");
    }
}
