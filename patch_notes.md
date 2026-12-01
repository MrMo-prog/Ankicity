# Anki-City Patch Notes

## Version 1.3.0 — Winter Forest
The Winter Forest opens in December with 24 Advent days. Complete reviews to unlock the next available day, earn a resource, and reveal a new character, decoration, or interaction. You can catch up on missed days and replay unlocked animations from the forest or calendar.

## What’s new

- **A redesigned Winter Forest.** Explore the snowy clearing with its skating pond, Christmas tree, fire barrel, and gingerbread cabin. Watch the children’s snowball fight, send the snowman sledding, or see Santa fly across the sky.
- **Three difficulty levels.** Easy, Normal, and Hard adjust building costs and require 10, 25, or 50 reviews per Advent day, respectively. Normal keeps the original building prices. You can switch difficulty without losing existing city progress.
- **Improved review Undo.** Undo reverses city and Advent progress tied to that review. Re-answering the same review keeps its original random outcome, and Artisan rewards can’t be claimed twice through Undo.

## City improvements

- Smoother dashboard resizing and more consistent Level 4 building sizes.
- Haggler discounts apply only to buildings with an eligible upgrade.
- Clearer Builder and Tavern descriptions, plus a transparent climbing-house skin.

## Download

Download the `.ankiaddon` file from this release’s Assets and open it with Anki. Restart Anki after installing the update.

---

## 🚀 Version 1.2.0 (Urgent Fixes & Mechanics Refinement)
- **UI Modal Dismissal:** Added a backdrop outside-click listener to all popups. Clicking or tapping anywhere outside a popup window now automatically accepts/claims rewards and safely closes the modal.
- **Haggler Artisan Correction:** 
  - The Haggler now targets a single specific building index on the street that is eligible for upgrade, rather than a general building type.
  - The upgrade discount is automatically consumed and removed for the rest of the day after that building index is upgraded.
  - Added a filter to prevent the Haggler from choosing buildings blocked by population gate restrictions.
  - Cost calculations now guarantee a minimum discount of at least 1 resource (for cost > 0) and use precise round-half-to-even logic matching Python standard rounding.
- **Four-Tier Daily Streak Engine:**
  - Overhauled consecutive daily streak calculation to track four separate streaks for 50, 100, 200, and 500 reviews milestones.
  - The HUD flame icon remains dimmed and inactive at the start of a day (displaying `X Ankis`) until you reach the 50 reviews milestone.
  - When crossing milestones during card reviews, brief toast notifications slide in at the bottom-right corner to show the milestone and reward state without disrupting your study flow.
  - Clicking the HUD streak display opens a detailed overview modal displaying all four active streaks simultaneously.
- **House Upgrade Phrasing:** Clarified description texts in the housing upgrade menu to show exact baseline capacity increases (e.g. "+10 population" instead of misleading total "+15" for Level 2).
- **Builder Bonus Persistence:** Fixed a bug in the street sanitization logic that was resetting the Builder's permanent double-drop chance (`extra_double`) bonus on reload.

---


## 🪙 1. Balanced Building Upgrade Costs
- **Smooth Progression Costs:** Completely balanced and tuned the resource upgrade costs for all buildings (Houses, Town Hall, Tavern, Straw Mill, Sawmill, Quarry, Gold Mine, and Crafting Hut) to ensure leveling up your city feels rewarding and fair.

---

## 🛠️ 2. New Building: Crafting Hut & Daily Artisans
- **The Crafting Hut:** Added the Crafting Hut (up to Level 5). Each upgrade levels up one of your daily artisans. At Level 5, all artisans are guaranteed Level 2.
- **Daily Artisans:** Choose one of your daily artisans to help you during your studies:
  - **Builder:** Completes shifts to permanently upgrade a random building in your city. It chooses randomly between your Houses (granting +2 population at Level 1, +5 at Level 2) and your Resource buildings (granting +1% double-drop chance at Level 1, +2% at Level 2). Permanent bonuses are visible in the building sky popovers.
  - **Merchant:** Finds extra random resource drops during study.
  - **Haggler:** Secures upgrade discounts on a random building type.
  - **Alchemist:** Transmutes common resources into rarer ones (e.g. Straw into Stone or Gold).
- **Artisan Selection:** Choose your active artisan daily from a draw of unique options. If you have not chosen anyone before, you can choose from all 4 options.

---

## 📖 3. Pre-credited Study Reviews for Artisans
- **Carryover Progress:** If you complete card reviews today before choosing your daily artisan, those reviews count towards their shift target. If you've already completed enough reviews today to meet their target, their effect triggers immediately upon selection.

---

## 🔥 4. Consecutive Study Streak & Milestones
- **50-Review Daily Minimum:** A day now only counts towards your consecutive study streak if you complete **at least 50 reviews** on that day.
- **Milestone Indicators:** The HUD next to the flame icon displays your consecutive streak and today's current milestone based on your reviews today (e.g. `🔥 4d 50 Ankis`, `🔥 4d 100 Ankis`).
- **Real-Time Milestone Drops:** Cross study milestones today (`50`, `100`, `200`, and `500` reviews) to receive **1 random resource** instantly with a toast notification in the card reviewer.

---

## 🍻 5. Tavern Trade Hub Expansion
- **Reverse Trading:** Leveling up your Tavern unlocks advanced trade ratios. At Level 4, you can reverse trade rarer resources back into common ones:
  - Trade 1x Gold back into 3x Stone (Lossless).
  - Trade 1x Stone back into 2x Wood (Taxed).

---

## 👥 6. Scaling Population Milestones
- Reaching city population milestones (every 100 population) now awards scaling resource rewards instead of a static 5:
  - **100 Pop:** 5 resource drops
  - **200 Pop:** 6 resource drops
  - **500 Pop:** 9 resource drops

---

## 🎭 7. Flavorful House Skins
- Level 4 houses now support cosmetic skins which can be purchased using your resources:
  - **Colourful House**
  - **Observatory House**
  - **Cozy Cottage**
  - **Mansion**

---

## 🎨 8. Visual & Alignment Fixes
- **Artisan Shop Position:** Fixed visual alignment issues for the Crafting Hut (Levels 1-5) so the buildings sit flat on the street instead of floating in the air.
- **Clean Assets:** Removed white background borders and pixels on high-level assets to blend in seamlessly with the dark interface.
