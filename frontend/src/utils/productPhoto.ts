// A few older catalog rows still reference the JPEGs replaced by bundled WebP files.
// Resolve these only for display, leaving saved product data and uploads untouched.
export function productPhoto(url: string): string {
  return url.replace(/^\/products\/(biscuit_(?:5|11)|dress_washing_(?:4|8))\.jpg$/, "/products/$1.webp");
}
