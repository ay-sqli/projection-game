// Fait apparaître l'app dans le lanceur des projecteurs et boîtiers sous Android TV
// (catégorie LEANBACK_LAUNCHER), sans exiger d'écran tactile.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

module.exports = function withTvLauncher(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;

    manifest['uses-feature'] = manifest['uses-feature'] || [];
    for (const name of ['android.software.leanback', 'android.hardware.touchscreen']) {
      if (!manifest['uses-feature'].some((f) => f.$['android:name'] === name)) {
        manifest['uses-feature'].push({ $: { 'android:name': name, 'android:required': 'false' } });
      }
    }

    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    const launcher = (activity['intent-filter'] || []).find((filter) =>
      (filter.category || []).some((c) => c.$['android:name'] === 'android.intent.category.LAUNCHER')
    );
    if (launcher && !launcher.category.some((c) => c.$['android:name'] === 'android.intent.category.LEANBACK_LAUNCHER')) {
      launcher.category.push({ $: { 'android:name': 'android.intent.category.LEANBACK_LAUNCHER' } });
    }
    return cfg;
  });
};
