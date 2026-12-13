// Firebase's Android SDK (firebase-auth 25) ships Kotlin 2.4 metadata, but
// this Expo SDK compiles with Kotlin 2.2, which only reads metadata up to 2.3.
// Skipping the metadata version check lets @react-native-firebase/auth compile.
// Remove this plugin once Expo moves to Kotlin 2.3 or newer.
const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// kumustacheck: kotlin metadata fix';
const SNIPPET = `
${MARKER}
allprojects {
  tasks.withType(org.jetbrains.kotlin.gradle.tasks.KotlinCompile).configureEach {
    compilerOptions.freeCompilerArgs.add("-Xskip-metadata-version-check")
  }
}
`;

module.exports = function withKotlinMetadataFix(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language === 'groovy' && !cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents += SNIPPET;
    }
    return cfg;
  });
};
