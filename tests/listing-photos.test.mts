import assert from "node:assert/strict";
import test from "node:test";
import {
  extractListingPhotos,
  sanitizeListingPhotoUrl,
} from "../src/lib/listing-photos.ts";

test("rejects invalid, non-https, avatar, and platform asset URLs", () => {
  assert.equal(sanitizeListingPhotoUrl("http://a0.muscache.com/im/pictures/1.jpg"), null);
  assert.equal(
    sanitizeListingPhotoUrl("https://a0.muscache.com/im/pictures/user_profile/avatar.jpg"),
    null
  );
  assert.equal(
    sanitizeListingPhotoUrl("https://a0.muscache.com/airbnb/static/AirbnbPlatformAssets/icon.png"),
    null
  );
  assert.equal(
    sanitizeListingPhotoUrl("https://a0.muscache.com/im/pictures/miso/Hosting-123/original/1.jpeg?im_w=1200"),
    "https://a0.muscache.com/im/pictures/miso/Hosting-123/original/1.jpeg?im_w=1200"
  );
});

test("extracts and deduplicates gallery photos preferring higher resolution", () => {
  const html = `
    <meta property="og:image" content="https://a0.muscache.com/im/pictures/hero.jpg?im_w=720" />
    <script type="application/ld+json">
      ${JSON.stringify({
        "@type": "Hotel",
        image: [
          "https://a0.muscache.com/im/pictures/hero.jpg?im_w=1200",
          { url: "https://a0.muscache.com/im/pictures/room.jpg?im_w=960" },
        ],
      })}
    </script>
  `;
  const markdown = `
# Paris Hotel
![Hero](https://a0.muscache.com/im/pictures/lobby.jpg?im_w=720)
## Guest reviews
![Reviewer](https://a0.muscache.com/im/pictures/unrelated-review.jpg?im_w=720)
  `;
  const photos = extractListingPhotos(html, markdown, [
    "https://a0.muscache.com/im/pictures/bar.jpg?im_w=1200",
  ]);
  assert.deepEqual(photos, [
    "https://a0.muscache.com/im/pictures/bar.jpg?im_w=1200",
    "https://a0.muscache.com/im/pictures/hero.jpg?im_w=1200",
    "https://a0.muscache.com/im/pictures/room.jpg?im_w=960",
    "https://a0.muscache.com/im/pictures/lobby.jpg?im_w=720",
  ]);
});
