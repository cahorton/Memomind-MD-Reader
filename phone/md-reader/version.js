// One release number for both halves: the glasses plugin's version is
// RELEASE, the phone plugin's is 0.RELEASE.0 (its package needs x.y.z).
// test/render.test.mjs checks both manifests, package.json and the glasses'
// GLASSES_VERSION against it, so bump them all together.
export const RELEASE = 26;
export const PHONE_VERSION = `0.${RELEASE}.0`;
