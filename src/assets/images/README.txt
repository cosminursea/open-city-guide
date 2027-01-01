Photos live here so the build can resize them and serve AVIF and WebP.
The browser editor uploads to src/assets/images/uploads/, referenced in content files as
"/images/uploads/...". A photo added by hand goes in the same folder, referenced the same way.
npm run photos:unused lists the photos nothing uses any more.
