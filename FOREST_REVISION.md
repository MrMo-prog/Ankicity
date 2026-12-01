# Winter Forest reference revision

The scene uses `Snowy Sunset Cabin Clearing.png` as its background. The coordinates and relative sprite sizes come from `Twilight Christmas Woodland Celebration.png`. Sprites and background scale together with the scene, and taller views can scroll horizontally to show the full composition.

The owl, scarf and icicles now sit on the left tree. The doghouse, dog, feeder, snowman and sled form the left clearing. The two children occupy the foreground positions shown in the reference. The decorated pine, fire barrel and gift elf sit across the center. The skater stands on the pond, the reindeer and squirrel are to its right, the cabin stays at the far right, and Santa crosses the upper sky facing left. The clean plate already contains the cabin and the left tree. Their seasonal overlays are clipped to those landmarks.

Replay revisions cover the dog’s lap, snowman wave, owl and reindeer glances, both children’s waves and snowball fight, sled glide and snowman ride, squirrel nibble, skating and recovery, gift wobble, fire-barrel warming, feeder visits, scarf shake and icicle glints. Shared replays lock their participating objects and restore temporary layers, poses and particles on completion or scene change.

The original snowfall, shooting stars, tree glow, house glow, reindeer nose pulse and Santa flight timing were retained. Window glow positions were aligned to the new cabin, and Santa’s flight direction follows the reference.

The source illustrations differ slightly between the two supplied plates. The cabin overlay may show small seams, and the independent sprites differ in pose and silhouette from the composite. The skating fall, elf catch step and some animal gestures use the existing artwork with timed motion and would benefit from dedicated pose frames. Browser testing does not verify behavior inside Anki’s Qt webview.

A central coordinator reviewed the shared replay runtime and integrated changes from 24 separate day assignments using GPT Sol Medium. The preserved effects received review assignments, and other days received motion revisions or a review that refined their staged motion.

Verification included all 24 replays, duplicate clicks, two-object locks, cleanup, reduced motion, scene transitions, resize proportions at 800×250 and 1440×800, first-launch bridge timing, and the empty forest. The 41 existing Python tests also passed.
