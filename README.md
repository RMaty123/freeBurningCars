# Free Burnin’n Cars

A 3D arcade racing game for the living room, inspired by **Burnin' Rubber 5 Air** from AirConsole.
The game runs in a browser on a PC / TV, **the phones are the controllers** – scan a QR code and you are in, nothing has to be typed in anywhere.
Its own Node.js server – no AirConsole and no internet needed.

- up to **4 players** in split screen + **0 to 7 AI rivals** as you set them (at most 8 cars on track)
- **5 primary weapons to choose from** (a minigun, a heavy machine gun, a pair of lasers on the doors, an EMP transmitter, a dispenser of flammable smoke) and **4 secondary ones** (homing rockets, mines, balls poured out in eights, a grappling hook that brakes whoever it catches), plus repair, nitro, a force shield, an anti-overtaking blocker, invisibility and a C4 charge that takes a quarter of the map with it
- **5 tracks**: Sunset Canyon (a desert at sunset), Neon City (a night city), Alpine Rush (forest and mountains), Ghost Runway (an abandoned airport at night) and Test Strip (an eight-lane test oval)
- **12 cars** that really do drive differently – from a formula car and a hypercar to a truck (up to a 1.6× difference per lap)
- two-tone paint, four paint finishes, brake discs with coloured calipers – every car looks different
- wrecking rivals, respawns, positions, laps, points for your place and for every car wrecked
- all the graphics and sound are procedural (no downloaded models, textures or sounds)

## Running it (Windows)

You need [Node.js](https://nodejs.org) version 18 or newer (LTS recommended).

```
npm install
npm run dev
```

Then open **http://localhost:3000** on the PC (Chrome or Edge).

1. A QR code appears on the screen – scan it with your phone (the phone has to be on the **same Wi-Fi** as the PC).
2. Enter a name and press JOIN – **no room code is typed in anywhere**. The phone finds the running game by itself; if several games were running on the network, the QR code tells them apart. The first player to join controls the menu.
3. **PICK A TRACK** → big track cards appear on the screen. You move them with the phone (LEFT / RIGHT), **SELECT** confirms, the back arrow returns to the lobby.
4. **Car picker** → every player gets their own panel on the screen with a 3D car and its stats. On the phone you tap a car in the catalogue and then have to **CONFIRM** it (CHANGE CAR takes the confirmation back). Once everyone has confirmed, the race starts.
5. After the race the game returns to the track picker.

Without a phone: **ENTER** adds a keyboard player, another **ENTER** opens the track picker and then the car picker (←/→ everywhere, ENTER confirms, ESC goes back). The **N** key lets the keyboard player set a **nickname** – it is saved in the browser, so next time there is nothing to type.

### The address in the QR code and switching networks

The server looks into the routing table (`route print`) and puts the address of the network card that has the **default gateway** into the QR code – that is, the one the PC is connected to the router with. Virtual adapters (VirtualBox, WSL, Hyper-V…) come after it.

When the PC has several network cards (Wi-Fi + cable, VPN, WSL…), there is a discreet **"another network ▾"** under the QR code – it expands a list of all the addresses and a click (or the `N` key) switches which address the QR code carries. Every card has its own QR code, so if the phone cannot reach one, you try the other without restarting the game. With a single card the switch is not shown at all.

The address can still be forced: `set HOST_IP=192.168.1.50 && npm run dev`

### Full screen

- **PC:** after the first click or keypress the game goes full screen by itself (without an interaction the browser will not allow it). ESC leaves it, another click brings it back.
- **Android:** it switches after joining / the first touch and rotates to landscape. Top right there is the **menu (❚❚)** button – Resume, Exit / enter full screen, Leave the game. The system **Back** opens the menu too, so you cannot leave the game with it by accident. Once you leave full screen, the game stops forcing it. Better still, in Chrome use *⋮ → Add to Home screen* – the controller then starts full screen like an app.
- **iPhone:** Safari cannot do full screen for web pages. Use *Share → Add to Home Screen* and start the controller from the home screen icon.

### The screen going dark

The game keeps the screen lit by itself (Screen Wake Lock), so it neither goes dark nor starts a screensaver while playing – on the computer and on the phone. The lock is only taken while the window is visible, and the game takes it again after you come back from another tab.

On the computer this runs over `http://localhost:3000`. If the browser cannot do Wake Lock, the fallback kicks in: a silent 1 px video, which the system treats as a playing video and leaves the screen lit. If the computer still goes dark, it is usually the **sleep** setting in Windows (Settings → System → Power), which Wake Lock does not affect – it keeps the screen on, but not the whole PC awake.

### When the phone will not connect

- Windows Firewall: on the first start, allow Node.js access to the **private network**.
- The PC and the phone have to be on the same network (not a "guest network", not mobile data).
- Try another network card under the QR code (the tile or the `N` key).
- The address can be typed by hand too: `http://PC-IP-ADDRESS:3000/controller.html` (the server prints it into the console).
- A different port: `set PORT=3001 && npm run dev`

## Controls

**The throttle is held by the game itself** – you only steer, brake and shoot.

**Phone (landscape):** on top FIRE 1 (the primary weapon), DRIFT, FIRE 2 (the secondary weapon); below LEFT, BRAKE (hold it to reverse), RIGHT.

**On a computer** the controller is a waste of a keyboard and a monitor, so the **P** key switches it into PC mode – see below.

**Two control types – how you steer.** It is switched **on the PC in the main menu only**, with the `T` key – between *buttons* and *tilt*; there is no setting for it on the phone, the controller just follows what is selected. With tilt you hold the phone in landscape and tilt it like a wheel; the pad turns into four big buttons (FIRE 1 | FIRE 2 on top, DRIFT | BRAKE below) and in the middle there is a spirit level and the **LEVEL** button (it remembers how you are holding the phone right now – everything is measured from that position). Nothing else is configurable: the range and the sense of the steering are fixed.

Tilt reads `deviceorientation`: ±5° around zero is the dead zone, **±46° is full lock** (fixed, not configurable), and in between a power curve with a gentle middle. The output is smoothed by an adaptive filter – it smooths hard at rest, opens up while moving and barely lags – and it is sent rounded to 0.01 straight from the sensor handler, only when it changes. The zero is set when it is switched on and again at the start of every race. Browsers only release the sensors after permission (on an iPhone there is the ENABLE TILT button in the lobby for that) and **only over HTTPS or on localhost** – when the sensor sends nothing within 1.8 s, the controller falls back to buttons by itself and says why.

**Cheats.** The main switch is **on the computer only** – the `C` key in the main menu. They cannot be switched on from a phone. Cheats on do four things:

1. **The engine switch works on every map**, not just on the test ground – `X` on the keyboard and the START/STOP button in the middle of the phone.
2. **They offer the braking assist (BRAKE ASSIST)** – but that one is switched on by **every player for themselves**, not from the main menu.
3. **They unlock two more switches** of their own, on one small line that only appears under CHEATS while cheats are on, so the menu keeps its shape the rest of the time: `U` **endless FIRE 2 ammo** and `I` **two FIRE 2 weapons for all**. Both hang off the main switch – turning CHEATS off turns them off with it.

**Endless FIRE 2 ammo (`U`).** Every magazine starts **full** (`maxAmmo`, not the usual starting `ammo`) and nothing is ever taken out of it, so the counter simply stands still at that number. Only **people** get it – the bots race with what they are given. The rate of fire still holds, and so does everything else that holds a weapon back: an effect that is already running, the one-charge-at-a-time rule on the C4, a wall that is still standing. The cheat removes the magazine, not the weapon's own rules.

**Two FIRE 2 weapons for all (`I`).** Normally only the three junk cars carry two (`secSlots: 2` in their stats, paid for in handling). With this on, **every car carries at least two** – and whoever plays **on a computer carries four**, because only a keyboard has keys for them:

| slot | key | normally |
| --- | --- | --- |
| 1st | `E` | every car |
| 2nd | `R` | the junk cars only |
| 3rd | `T` | nobody – this cheat only |
| 4th | `F` | nobody – this cheat only |

`F` used to be a second key for the first slot; now it is the fourth slot's own key, so each of the four has exactly one. A phone stops at two, because the FIRE 2 button only splits into two halves. "On a computer" means the keyboard player on the main screen **and** anyone whose page is in PC mode – so a second computer mirroring the game gets its four as well.

In the picker the panel then reads **PICK UP TO FOUR WEAPONS · FIRE 2** and shows four boxes labelled by their keys (`E` `R` `T` `F`) instead of the phone's LEFT / RIGHT HALF, with the whole catalogue below marked with the same letters.

**The slots are an offer, not a quota.** Nothing is ever filled in for the player: the ones they have not picked stay `— empty —`, one weapon is enough to confirm, and whatever is still empty when the race starts simply is not there. **The window then shows exactly as many counters as the player picked** – pick one and you get one, pick three and you get three. The only thing guaranteed is the first slot, because a car with no FIRE 2 at all would have a dead button. The same now goes for the junk cars and their two slots, and for the phone: it used to insist on both before it let you confirm, and now it says `· you may add one more` instead.

With three or four counters on screen they are all drawn smaller and tighter, so the corner of the window does not fill up with them.

Measured end to end in the browser: the picker opened at **1 of 4** (just the weapon under the cursor), picking two more made it **3 of 4** with `F` still empty – and in the race the HUD showed **three counters**, the fourth hidden.

Measured (one car, all four slots, 1.5 s of holding each key): `E` rockets 2 → 0, `R` mines 20 → 13, `T` balls 15 → 10, `F` hook 4 → 2 – each key its own slot, its own magazine and its own rate of fire. With `U` on as well: all four held down for 6 seconds and the counters never moved, while the same car without the cheat emptied every one of them.

Under the bonnet the first two slots keep their own fields (`sec` / `sec2`, `secAmmo` / `secAmmo2`), because the phone, the bots, the HUD and the snapshot have always read them by name; the 3rd and 4th live in short arrays on the car (`secX`) and travel nowhere, since only a local keyboard ever fills them. The firing code asks for a slot number and does not care which is which (`secGunOf` / `secAmmoOf` / `secCdOf` in `sim.ts`). The two extra keys ride in the packed input integer as bits 16 and 17.

**The braking assist.** It is each player's own choice and **off by default**. It is switched on **only on the move, right on the driving controller** – there is no setting for it in any menu. With cheats on, an **ASSIST OFF / ON** button appears at the top of the pad; a tap toggles it and it glows green when on. On the computer you press `Y` (also only during a race). The car takes it immediately, even mid-corner, so anybody can switch the assist on and off whenever they like during a race – and one player can run with it while the others race clean. The choice carries over to the next race; in the lobby the player then shows `· braking assist`, but it cannot be toggled there.

**How the assist thinks.** It is not "the brakes switched on" but three layers, of which the strictest always applies:

1. **The corner ahead.** It walks the curvature of the track exactly as far as the *real* braking distance from the current speed (not a fixed few dozen metres) and for every spot computes how fast it can be taken – from the lateral grip and from how sharply the car can turn at that speed at all. And it takes into account that **the track is wide**: a corner can be taken on a gentler arc than its axis has, so the assist does not brake for a thread down the middle. Then it asks the question backwards: *if I braked from now on, how fast would I arrive there?* The braking distance includes air drag, so it holds at the top end too, where the car is 70 % faster.
2. **Is lifting off enough?** Gentle corners are handled without the brake – the assist only lifts off (by at most 60 %, and only when the corner is within 45 m). It reaches for the brake only when coasting alone is not enough. That is the difference between "the car takes a little off" and "the car is braking under my hands".
3. **"I am not getting round this."** It computes how sharp an arc the car would have to describe *now* to get back to its line and compares it with what the steering has at this speed. When it comes up short, it brakes by the size of the gap. This layer sees what the curvature ahead cannot: entering from the inside out, being thrown off after a hit or a crash, a tail that has stepped out. Thanks to it the first layer can be generous – it lets the player run fast and speaks up firmly only when it genuinely will not fit.

The result is **smoothed**: it comes on quickly (9/s) and releases gently (3.5/s), so the car does not snatch and it does not keep flicking on and off. When the assist brakes, **the brake lights come on** and the BRAKE button on the phone lights up – you can see that the car is doing it, not the player. It **has no say in a drift** (holding DRIFT is intentional), it **switches off after an EMP hit** (jamming is a weapon, it has nothing to save you from there) and it does nothing on the open ground.

Measured across every circuit and every car type on a car that keeps the throttle flat and never brakes (3 laps, average):

| driver | guardrail impacts | impact force | 3 laps |
| --- | --- | --- | --- |
| no assist | 1258 | 20151 | 81.9 s |
| with the old assist | 480 | 5212 | 84.5 s |
| **with the new assist** | **0** | **0** | **89.6 s** |
| the AI driving itself (for comparison) | 41 | 275 | 88.4 s |

And the same thing with a **decent driver** (the AI steers, the throttle still flat) – that is where the difference shows most:

| | impacts | 3 laps |
| --- | --- | --- |
| with the old assist | 330 | 82.4 s |
| **with the new assist** | **0** | **85.9 s** |

So: whoever can hold a line gets through a whole race with the assist **without touching the guardrails once** and is **faster than the AI**, which looks after its own speed (85.9 s vs 88.4 s). Whoever cannot hold a line loses a few seconds, but instead of 1258 impacts has none. The assist does not drive for you – it just will not let you fly into a corner at a speed you cannot stop from.

**Keyboard:**

| Key | Action |
| --- | --- |
| A D / left, right arrows | steering |
| S / down arrow | brake, reverse – and with somebody on the hook it brakes them too (the rope brake) |
| Q (or SPACE) | FIRE 1 – the chosen weapon (with PRISM you hold to charge and release to fire, PULSE charges itself and a tap lets it go, FUMES can simply be held down and lays a line of clouds) |
| W (or SHIFT) | drift |
| E | the secondary weapon (rocket / mine / balls / hook / repair / nitro / shield / blocker) |
| R | the second FIRE 2 weapon (the junk cars, or anybody with the two-weapon cheat) |
| X | switch the engine off/on (the test ground; with cheats on, everywhere) |
| Y | braking assist on/off (with cheats on only, your own choice, even on the move) |
| T / F | the 3rd and 4th FIRE 2 weapon – only with the two-weapon cheat on |
| H | my car on the whole window instead of the split screen, and back |
| ESC | end the race |

In the lobby there is also: `L` laps, `B` the number of AI, `O` difficulty, `T` the control type (buttons / tilt), `C` cheats, `U` endless FIRE 2 ammo and `I` two FIRE 2 weapons for all (both only while cheats are on), `Y` the braking assist, `N` the network card in the QR code.

That keeps the whole of the controls under the left hand on **Q W A S D** – the thumb has SPACE free as the alternative for firing.

**In the lobby (keyboard on the PC):** `N` nickname · `L` the number of laps · `B` the number of AI rivals · `O` AI difficulty · `G` graphics quality · `M` sound

The number of AI rivals can be set from 0 (then only the connected players race) up to as many as fit next to the players within eight cars – with the − / + buttons next to **RIVALS (AI)** on the first player's phone, or the `B` key on the PC. When another player joins and there is no room left, the number of AI drops by itself.

### PC mode – a controller on a computer

Whoever joins from a second computer does not have to squint at the TV. On the controller page the **P** key
switches the whole page into **PC mode**: the window then shows exactly what the main screen shows – the same
lobby, the same pickers, the same split screen of every player and the same HUD – and you drive with the keyboard.

**H gives your car the whole window.** It works the same on every computer the game is driven from, the main
screen included: press it and the split screen goes away, leaving only the car you are driving, full size, with
its own HUD. Press it again for the split screen back. On the main screen that is the keyboard player's car; in
PC mode it is yours; and on a television with a single phone player, that player's. The choice carries over into
the next race, and through resizing the window.

The HUD is plain HTML placed at pixel positions worked out from the windows underneath it, so **a window that
changes size has to have both redone**. It did not use to: the 3D views resized and the HUD stayed where the old
window had been. On the main screen that rarely showed, because it is usually full screen before a race starts;
in PC mode it showed every time, since going full screen after the first keypress *is* a resize – measured, the
panels ended up 400 px out of place. Now any resize lays the windows and the HUD out again, the current H choice
included.

| Key | What it does in PC mode |
| --- | --- |
| **P** | switch between the phone-style controller and PC mode |
| **H** | your car fills the whole window instead of sharing it (`+` does the same) |
| A D S Q W E R, X, Y | drive, exactly as on the main computer |
| ←/→, ENTER, ESC | the menus (what the LEFT / SELECT / back buttons do on a phone) |

It is the same page as the main screen (`/?pc=1`), which is why it looks identical – it is the same code.
What is **not** the same is who computes the race. The game is still simulated in exactly one place, on the main
screen, and PC mode only receives:

| What | How often | What is in it |
| --- | --- | --- |
| setup | once per race | the track, the laps and the cars with their weapons, so the mirror builds the same world |
| snapshot | 20× a second | everything that moves: cars, bullets, rockets, hooks, EMP waves – and, only when they have actually changed, the mines and balls lying about, the volcanic bombs, which crates are gone and the lap, position and ammo of each car |
| scene | on every change | the phase, the players and the settings, so the menus match |

The crates are not sent at all: their layout follows from the track alone, so the mirror works out the same one
by itself. Nor is anything sent twice: a mine that has come to rest, a crate nobody has touched and a lap counter
that has not moved are left out of the snapshot, and the mirror keeps what the last one said. That is worth about
a fifth of the traffic — measured over a 120 s race with eight cars and every weapon in play, **24.6 kB/s went
down to 20.3 kB/s**, of which the cars themselves are 84 %.

**Keeping the picture smooth** is the part that actually decides whether it stutters, and it is not about bandwidth:

* **Snapshots are stamped with real time**, not with the simulation's own clock. When the main screen's frame rate
  dips, its simulation falls behind real time; a mirror pacing the picture by those stamps kept running out of
  future and jerking.
* **The delay the picture is drawn behind is measured, not fixed.** The mirror watches how often snapshots really
  arrive and how evenly, and stays about one and a half gaps behind (0.06–0.4 s). A fixed 90 ms was fine on a quiet
  network and hopeless the moment the main screen dropped to 12 fps, because the gaps were longer than the budget.
* **Snapshots are delivered reliably.** Sending them "volatile" so that late ones are dropped rather than queued
  sounds right and was tried: measured, **a third of them never arrived**, and with them the state that is only
  sent when it changes. Reliable and in order it is.

Measured against the main screen, car by car, in the same race: health, position, lap, weapons, ammo, the crates
picked up and everything lying on the track all came out identical, and the cars sat 3.5–6.5 m behind at
150–230 km/h, which is the interpolation delay and nothing else.

The keyboard behaves like the buttons on a phone: it sends commands and driving input and then waits for what the
main screen decides, so nothing can be picked here that the main screen does not know about. Who you are (the
player and their slot) is kept in the browser, so switching between the phone controller and PC mode keeps your slot.

While no PC-mode controller is connected, none of this is sent – a game played on phones alone costs exactly what it did before.

### Test Strip

The last track in the menu is the **test ground**: an oval with two kilometre-long straights, a 64 m wide roadway and eight lanes (3.8 km a lap). It is deliberately almost always straight, so the cars run flat out side by side and mostly shoot – handy for trying out cars, weapons and shootouts without corners. In the test simulation four times as many shots and wrecks happen on it as on a normal track.

The width and the lanes are ordinary data (`width`, `lanes` in `game/content/tracks.ts`), so a track of any width can be added the same way – the lines between the lanes are drawn in by themselves.

### Ghost Runway and elevation

**Ghost Runway** is an abandoned airport at night. The start lies on the raised approach road to the terminal (10 m), the track enters a parking garage and climbs it floor by floor: floor one (10 m) a long straight one way, a **180° hairpin** inside the building, floor two (16 m) a long straight back, a second **180° hairpin** and floor three (22 m) to the exit. From there the track runs onto a launch ramp and **drops out of the building** — the car lifts off the roadway, flies through the air and lands on the apron. Then comes the long runway in the south and a gentle climb back to the terminal along the western side.

The floors are **6 m** apart, so the hall has a high ceiling (5.2 m of clearance) and you can see across the whole level. That is why the garage is open: between the floors there are no solid walls, only low parapets, so from every straight you can see out into the night and at the other cars. Strip lights and high pipework hang from the ceiling, there are big white arrows on the floor and **white bays with parked cars** along the sides of the lanes; the columns stand on the edges of the bays so the hall stays open to see through. Block walls with a yellow stripe at floor level remain only in the shafts of the two hairpins, where they reach the ceiling (on the second one above the roof), so the ramp really does run inside the building and not just over the roof. On the roof there is air conditioning, vent stacks, a stairwell housing and red lights at the corners; the lip of the drop ramp is hatched and lit, so you can see from afar where the track ends.

The surroundings have their own airport silhouette, so that Ghost Runway is not confused with Neon City: instead of tall buildings there are wide low terminals and hangars on the horizon, a distant runway with white lights and a green/red threshold to the north, a blue taxiway to the east, and beyond them a beacon with a red warning light and two aircraft on approach with their navigation lights. The whole night is tuned to blue-green.

The elevation is again pure data: the track definition has an `elevation` array with a list of heights the same length as `points`. When it is missing, the track is flat. Between the points the height is smoothed by the same Catmull-Rom curve as the plan, so ramps have no kinks; the roadway, the guardrails, the piers, the cameras, the projectiles, the mines and the effects all take their height from the track. Uphill the car loses, downhill it picks up and on the lip of a ramp it lifts off – the length of the flight is decided by the slope it came onto the lip with. After landing, dust rises and the camera shakes. The geometry of all the tracks (length, heights, slopes and the smallest distance between opposing sections) is printed by `npm run check:tracks`.

### Cinder Bay – terrain instead of a roadway

**Cinder Bay** is a volcanic island and it is the first track where most of the experience comes from the landscape, not the asphalt. The track heights are not written by hand: they are computed from the terrain, so the road lies on the hillside and not on an embankment. Two parts of the track have no roadway at all.

| Section | What is waiting for you |
|---|---|
| Beach (120–660 m) | No asphalt, a 70 m wide strip of sand. Surf on the left, dunes on the right. There are boulders, barrels and beached boats in the sand, and wooden groynes in the shallows. |
| Fishing village | A narrow street between houses on stilts, garlands of lights overhead. |
| Jungle | A climb through dense growth past temple ruins and a waterfall. |
| Caldera rim (77–95 m) | A run along the edge with the lava lake some 35 m below you. This is where the volcanic bombs land. |
| Lava field (1960–2215 m) | No guardrails again: cooled black lava, glowing cracks, a ridge and behind it a **gorge full of lava** you have to fly over. |
| Harbour and the southern beach | A pier with a crane and containers, a bay with boats, a shipwreck in the surf and back to the start. |

**Surfaces.** The car knows what it is driving on and behaves accordingly (`game/terrain.ts`):

| Surface | Grip | Top speed | Rolling resistance |
|---|---|---|---|
| asphalt | 100 % | 100 % | – |
| wet sand by the water | 88 % | 82 % | medium |
| sand | 62 % | 74 % | high |
| cooled lava | 82 % | 90 % | low, but bumpy |
| grass | 56 % | 64 % | high |
| sea / lava | a few seconds of driving, then the car is gone | | |

From that follows the main decision on the beach: **by the water the sand is packed and you go almost a tenth faster** than on the loose sand in the middle. Whoever dares closer to the surf gains – whoever overdoes it ends up in the sea. The AI drives more carefully and keeps further from the water, so that line is an advantage for a human.

**Solid obstacles.** The boulders, bushes, barrels and crates in the open sections are not scenery: they are in one list that both the models and the physics are built from. A car bounces off a boulder and loses health, a bush it only breaks through, losing speed.

**The volcano.** Roughly every 38 s the volcano wakes up and spends about 13 s throwing rocks at the stretch from the jungle to the lava field. Every bomb announces itself first with a **glowing ring on the ground** – the closer the impact, the faster it blinks and the smaller it is. An impact takes health and throws the car.

**Adding your own terrain.** After every change to the landscape the track heights are recomputed with `npm run gen:elev` (the output is copied into the `elevation` array). The terrain itself is pure maths in `game/content/terrains.ts`: a height function, a surface function, the vertex colour and an obstacle generator. The track points to it with the `terrain` key, lists the open sections in `wild` and switches the volcano on in `hazard`. The renderer (`render/terrain.ts`) and the simulation read the same height field, so the picture and the physics cannot part company.

### Primary weapons (FIRE 1)

After the car picker comes the **weapon picker** – a grid with previews on the phone, the weapon model and its stat bars on the screen. Every player picks their own weapon, bots get theirs in rotation.

| Weapon | How it fires | Numbers |
| --- | --- | --- |
| **VULCAN** | a rotary minigun, its barrels spin while firing, it leads its target well | 1.7 dmg / round, 20 rounds a second (≈ 34 dmg/s) |
| **BREAKER** | a slow heavy machine gun, weaker leading, big hits | 13 dmg / round, 2.5 rounds a second (≈ 32 dmg/s) |
| **PRISM** | **two lasers on the doors**, charged by holding FIRE 1 | 110 dmg per hit, range 58 m, up to 5 s of charging |
| **PULSE** | **an EMP transmitter on the bonnet**, releases a ring wave around itself | a 15 % chance of tearing a car apart, otherwise 22 dmg + 1.5 s of scrambled steering, a 42 m ring, 5 s of charging |
| **FUMES** | **two canister mortars on the bonnet**, drops clouds of flammable smoke behind the car. It shoots at nobody | 0 dmg by itself; a cloud that is set off does 70 dmg across 17 m. A cloud every 0.8 s, 10 of them out at a time |

PRISM is a **side weapon**: two laser cannons bolted onto the outside of the doors, visible on the car itself (`mount: 'side'`, `twin: true`). **Holding FIRE 1 charges it, releasing fires it** and the beams then burn **for as long as it was charged** – at most 5 seconds (`BEAM_MAX` in `game/guns.ts`). Both cannons fire at once, each straight ahead out of its own muzzle; the beam stops at the first car in its path and takes health for as long as it holds on it, so you can "sweep" it across a rival.

A hit is a **single 110 hp blow, not damage dripping away** – one swipe of the beam across a rival and they take all of it. Ordinary cars (70–100 hp) therefore go down to one hit, heavy ones (BRUTE 120, TRAILBLAZER 130, TITAN 170, HAULER 200) survive one and fall to the second. While the beam holds on a car, the next blow comes only after `rehit` (0.7 s), and it is counted per car, not per beam – so both cannons together do not add up to double. A bot shooting at a player does 55 % as with the other weapons, so the player survives the first hit.

The beam's range is **58 m** – shorter than the machine guns (95 and 110 m). That is not an arbitrary number: measuring every beam hit showed that 59 % of them land within 20 m, 90 % within 56 m and beyond 75 m a beam never hits at all (it has no leading, it goes exactly where the car's nose points). So PRISM has to get within reach of a rival, where it is vulnerable itself.

The cannon lenses light up gradually while charging, so you can tell on the car that somebody is about to fire; the charge gauge is in the HUD and on the FIRE 1 button on the phone too.

**The weapon is a property of the player, not of the car** – every car can carry any weapon and its model changes accordingly: machine guns sit on the bonnet, laser cannons on the doors (and the size of the cannons adapts to the car, so a formula car does not have a truck's cannon on its flank). The same pair of cannons is also the weapon's model in the menu, so in the menu you see exactly what will be sticking out of your doors.

**Leading on the machine guns:** the weapon finds a target in a cone ahead of the car (`cone`) and turns the barrel to where the car will arrive – but only by part of the correction (`aim`) and by at most `aimMax`. The rounds themselves then fly straight. These are all numbers in `game/content/guns.ts`, so the leading can be made harsher for anybody or switched off (`aim: 0`).

Crates: the green one repairs, the red one refills FIRE 2 ammo (rockets or mines – whatever the player is running) and **the blue one speeds the car up 1.7× for 5 seconds** (the `BOOST_TIME` and `BOOST_SPEED` constants in `sim.ts`). There is no nitro on a button in the game.

### FUMES – flammable smoke

FUMES is the only primary weapon that **carries no damage of its own**. It does not shoot: pressing FIRE 1 lobs a canister out behind the rear bumper and a **cloud of greenish smoke** swells there in 0.7 s to a radius of 7 m, and then just sits. It is harmless. **Nothing a car can do sets it off** – not driving through it, not bullets, not an EMP wave.

Two things light it, and only those two: **a laser** crossing it, and **any blast** that reaches it. And because a cloud going up is itself a blast, a **laid line of clouds goes off one after another**. So the weapon does not deal damage, it **puts damage on the track** – you lay the field and bring the spark yourself with FIRE 2 (a rocket, a mine, the C4), or you wait for a rival to bring it for you.

| | |
| --- | --- |
| the drop rate | `cd` **0.8 s** – the button can be held down; at racing speed that is a cloud about every 35 m |
| how many at a time | `smokeMax` **10 per car** (the oldest gives way, so laying never fails), `MAX_SMOKES` **72** on the whole track |
| the cloud | `smokeR` **7 m**, swells in `SMOKE_SWELL` **0.7 s**, and drifts apart by itself after `smokeLife` **14 s** |
| what lights it | a laser beam crossing it, or any blast whose radius reaches **inside** the cloud (not only its middle) |
| what it does when lit | a **0.05–0.2 s fuse**, then **70 dmg across 17 m** with a gentle falloff, a 34 kick and a 5 lift |
| what does **not** light it | bullets, a car driving through it, an EMP wave, the cloud's own age |

Measured (open flat ground, one cloud, a car standing still at the given distance from it):

| distance | 90 hp car |
| --- | --- |
| 0 m | 90 → 21 hp (−69) |
| 5 m | 90 → 34 hp (−56) |
| 10 m | 90 → 49 hp (−41) |
| 14 m | 90 → 60 hp (−30) |
| 16 m | 90 → 66 hp (−24) |
| 18 m and beyond | nothing |

And measured the rest of it: the button held for 10 s dropped **13 clouds** with **10 lying out** (the cap working); VULCAN firing into a cloud for 3 s set off **0** of them and a car driven straight through set off **0**; one PRISM beam through a cloud set off **1**; and a line of **8 clouds 12 m apart, lit by a single small blast at one end, went up 8 of 8 in a chain**.

The weapon is drawn as **two stubby canister mortars on the bonnet**, pointing up and back because the canisters are lobbed over the car. The cloud itself is three lumpy low-poly blobs turning slowly (one draw call for every cloud on the track), with a thin trickle of drifting smoke while it is young. When it goes up it is deliberately not a rocket's explosion: a **green flash** of the gas catching, then a low fireball the size of the cloud, two rings of fire running out along the ground and a standing column of near-black smoke. The sounds are a short hiss on the drop (`audio.fumes`) and a soft whump and roar when it catches (`audio.flare`).

The clouds travel to the mirrored PCs in their own snapshot block (`f`), and because a cloud only swells and then sits, the block is **sent only when it has actually changed** – a track full of clouds costs nothing while nobody is laying new ones.

Bots with FUMES lay their clouds when **somebody is on their tail** (within 70 m behind), and simply hold the button down – the drop cooldown paces them. They have nothing to aim at, so they do not use the normal targeting at all.

### PULSE – the EMP wave

PULSE is the only primary weapon that does not aim and is not charged by hand:

1. **The transmitter charges itself** from the start of the race, over and over – the player has to do nothing for it. The core on the bonnet lights up gradually and a bar fills in the HUD.
2. After **5 seconds** it is full: the core starts pulsing, a beep sounds and **a tap on FIRE 1** lets the wave go. Right after firing it starts charging again.

The wave races out from the car in a ring and in 0.55 s expands to **42 metres**. Every car hit has a **15 % chance of being torn apart outright**. It used to be 40 %, but measurements (6 cars with the same weapon, all circuits, 4 seeds) showed that at that rate the wave destroyed 13.6 cars a minute – almost as many as PRISM (15.3), and without any aiming or charging. At 15 % it is 9.6/min, a little above BREAKER (7.7). Even with no such chance at all the weapon is usable (6.9/min), because 22 dmg in a ring and scrambled steering hurt by themselves. Whoever survives takes 22 dmg and gets **1.5 seconds of scrambled steering**: **three random arrows of half a second each**, so it can be left-right-right, right-right-right or any other combination. While jammed, the car listens to neither the player nor the bot and goes wherever the arrows send it. The wave hits everyone only once and misses the car that fired it.

That makes it the strongest weapon in the game: in a tight field one wave can take two or three cars at once and there is no dodging it. The price is the charging – five seconds during which there is nothing to do but drive and hope somebody wanders into range.

The animation is deliberately cheap: two thin rings (one along the ground, the other at car height) that race outwards and fade along the way. A sphere or a transparent wall would wash out half the screen with additive blending, because the camera is often right in the wave's way – two rings cost two draw calls and read better.

### Secondary weapons (FIRE 2)

Right after the primary weapon comes the **secondary weapon picker** – the same screen, only a different catalogue. Every player picks their own, bots get theirs in rotation.

Every secondary has **its own colour**, so they can be told apart at a glance in the HUD and on the track: the rockets are **yellow** (an olive body with yellow rings and a black tip), the mines **red** (a black body with a red light), the balls **white** (a red-and-white sphere), the hook **blue** (a steel head, a blue winch), the shield **light blue** (a dome above a projector), the blocker **purple** (two posts with a grid of energy between them) invisibility **mint** (an emitter with a car above it that is halfway gone) and the C4 **orange** (the charge itself, with the plunger detonator standing beside it). The colour comes from `color` in `content/secondaries.ts` and is used by the HUD icon and by the menu model.

| Weapon | How it works | Magazine |
| --- | --- | --- |
| **ROCKETS** | a homing rocket straight ahead, 58 dmg within 8.5 m | 2 rounds, a crate adds 3 (cap 6) |
| **MINES** | drops a mine behind the car; whoever drives over it takes 46 dmg within 6.5 m | 20 rounds, a crate adds 6 (cap 20) |
| **BALLS** | scatters eight small red-and-white balls behind the car that fly out and roll; one does 9 dmg (a fifth of a mine) within 2.2 m | 15 volleys of eight, a crate adds 4 (cap 15) |
| **HOOK** | fires a rope out to 95 m with a lead on the target; whatever it catches, it reels you in to – and **if you brake, it brakes them with you**. It does no harm itself | 4 shots, a crate adds 2 (cap 6) |
| **REPAIR** | patches 45 % of the bodywork on the move. It shoots at nobody | 2 uses, a crate adds 1 (cap 3) |
| **NITRO** | kicks the car for 3 s, whenever you feel like it | 3 uses, a crate adds 2 (cap 5) |
| **SHIELD** | wraps the car in a force field for 4 s that swallows every hit. It shoots at nobody | 2 uses, a crate adds 1 (cap 3) |
| **BLOCKER** | raises an energy wall across the track behind the car for 5 s – whoever is behind it does not get past | 2 uses, a crate adds 1 (cap 3) |
| **INVISIBLE** | the car vanishes for 5 s – nobody sees it and nothing can lock onto it | 2 uses, a crate adds 1 (cap 3) |
| **C4** | press once to plant it, press again and a quarter of the map goes up | 1 charge, a crate adds 1 (cap 3) – one armed at a time |

A mine is dropped just behind the rear bumper and **arms for 0.8 s** – whoever laid it can drive over it in peace and **it never goes off under their own wheels**. Once armed it goes off for any other car that gets closer than 2.2 m to its centre. It lies there for 30 seconds and then disappears by itself, so the track does not silt up. A blast (your own or somebody else's) **sets off the other mines in range**, so a laid heap goes off one after another. The delay between drops is 0.22 s, so they can be poured out like beads – and because there are 20 of them, a whole corner can be mined.

The mine model is the same in the menu and on the track: a **black** hexagonal plate with a grey lid and a red light in the middle that **blinks differently by state** – unarmed it only smoulders, armed it pulses slowly, triggered it blinks at full. On the track it is drawn instanced (one draw call per material, however many lie there); mines and balls together never exceed 420 (`MAX_DROPS` in `sim.ts`).

**The balls** run on the same code as mines (both are a `Drop` in the simulation), they only have extra physics: when scattered, each of the eight balls gets a random velocity in a fan to the rear, some of the car's speed and a little upwards, then it bounces off the ground (gravity 20 m/s², bounce 42 %) and slows by rolling until friction stops it – usually within three seconds, spread over 4–5 metres. The rolling is computed in the simulation (`roll`, `yaw`), so on screen the balls honestly rotate in the direction they are flying. They are roughly half red and half white (a red cap on top and bottom, a wide band around the equator), so they can be seen on the asphalt from any side. They arm in 0.5 s, lie for 22 s and trigger at 1.2 m.

One ball does **a fifth of a mine**. The balls are small (a 17 cm radius), so they are harder to hit – but driving through a whole volley takes **about as much as one mine** (46 hp measured). How much you take away depends on how many balls you drive through. The chain reaction from a blast applies to them too, so driving through a heap gives a series of small hits one after another. The ball explosions are deliberately small: there are a lot of them, so they are drawn without shadows and with a small effect, so that pouring them out flat does not cost a single frame.

**The hook** is the only secondary that does no harm by itself – it is a tug. The launcher sits **on the right of the bonnet** (a winch with spools and a guide tube) and on firing a head with three claws flies out of it at 120 m/s. While it flies, it looks for another car within 6.5 m; if it finds nothing within 95 metres, it reels back.

The launcher **does not fire where the car's nose points, but where the target will be in a moment**. It finds the best target in a ±23° cone ahead and solves where its path crosses the hook's flight (the quadratic `|D + V·t| = speed·t` in `interceptDir`). The correction of the shot is limited to ±29°, so you still have to aim – the leading only makes up for the fact that the target has moved along in the meantime. What that does for the hit rate, measured on bots across all the tracks:

| | latch rate |
| --- | --- |
| short range (62 m), no leading | 36 % |
| range 95 m, no leading | 40 % |
| range 95 m + target leading | 58 % |
| **and on top of that a faster hook (120 m/s) and a 6.5 m catch** | **77 %** |

A faster hook helps twice over: there is less time for an error in the prediction and the target has less time to turn.

Once it latches on, the rope **pulls the shooter towards the hooked car** at 30 m/s² and at the same time more weakly (22 %) slows the hooked one – so that being held is noticeable. The shooter's nose turns itself along the rope, otherwise it would be dragged sideways. The rope lets go after 2.4 seconds, on closing to 5.5 m or when the rival breaks away beyond range. The pull is added in the simulation only **after** the car's step – if it went inside the physics, the lateral grip would eat it and the car would just scrape in place on the rope. Measured: from 29 metres the hook reels you in to 6 metres in about 1.5 seconds. Every car may have only one hook in the air.

#### The rope brake – brake with somebody on the hook and they brake with you

A rope has two ends, and that is the whole idea. Leave the brake pedal alone and the hook does what it always did: it **reels you in** to the rival. **Stand on the brake and the roles swap** – you stop being the one on the way somewhere and become an **anchor**, and the rival's speed goes with you. It is the only way in the game to take speed off somebody without hitting them.

It is **your own pedal** that counts, not the brake assist: an anchor is something you decide to be, not something a cheat does for you on the way into a corner. The pedal is analogue, so half a pedal is half an anchor.

What happens while the rope is tight (`taut` on the hook, 0…1, follows the pedal – up fast, down slower, because the other car is still being dragged):

| | |
| --- | --- |
| **the brake through the rope** | `ropeBrake` **22 m/s²** × taut takes the rival's speed away wherever they are pointing – about half of what a car's own brakes do (36–52) |
| **the haul back** | the weak 22 % tug on the rival rises to **50 %** of the pull, so they are dragged back towards you, not only slowed |
| **the reeling stops** | braking digs you in: the pull on **you** drops by 55 %, so the rope no longer hauls you forward while you are anchoring |
| **weight decides** | the drag is scaled by the **weight ratio of the two cars** (clamped 0.6–1.5), so a Hauler anchoring a Needle is not the same thing as a Needle anchoring a Hauler |
| **the rope pays for it** | a rope under strain does not hold as long: the hold timer burns at up to **1.8×**, so a full anchor is over in about **1.3 s** instead of 2.4 |

Measured on the flat with both cars flat out and equal (1.0 mass), 1.2 s on the rope – without a rope the rival would have gone from 162 up to **198** km/h:

| the pedal | the rival | the anchor keeps |
| --- | --- | --- |
| off | 162 → 180 km/h | 269 km/h (the old behaviour – you get reeled in) |
| a quarter | 162 → 159 km/h | 233 km/h |
| half | 162 → 137 km/h | 195 km/h |
| three quarters | 162 → 113 km/h | 152 km/h |
| **all the way** | **162 → 89 km/h** | 103 km/h |

So the anchor is not free: you lose most of your own speed with them, and the gap **grows** (12 → 29 m) instead of closing. It is a trade – you give up your own run to take somebody else's.

You can see it as well as feel it: the **rope thickens and heats up** (it glows orange as the strain rises), the car on the other end **drags its tyres** and smokes off the rear wheels, whoever is being dragged gets **DRAGGED BACK** in their window and a buzz on their phone, the one anchoring gets **ANCHORED**, and the rope **groans** while rubber screeches on the far end of it (`audio.anchor`). The message goes out once per pull (above 35 % of the pedal), not every frame, and the strain travels in the snapshot, so the mirrored PCs show it too.

A shield or going invisible still snaps the rope, so a rival with either in hand is not helpless.

The bots use it too (`anchorBrake` in `ai.ts`), but carefully: only on a straight, only above 40 % of their top speed, and only against somebody **placed ahead of them** – braking in a corner, or to spite a rival they are already beating, would only cost them the race.

**REPAIR and NITRO are not weapons** – they are used on yourself and do what the crates on the track do. They are deliberately a bit weaker than a crate (which patches 50 %, and crate nitro runs for 5 s), so that picking crates up around the track still pays off.

**The five you use on yourself have no wait between uses.** The only thing holding them back is the effect that is already running and then the empty magazine. Press the button while the shield, the blocker, invisibility or nitro is up and nothing happens and nothing is spent; the moment it drops you can light it again, and holding the button down does it for you. Repair does nothing at full health. So you can pour all three shields out one after another if you want to – a full magazine lasts 11.5 s that way – and that is your decision, not something the game second-guesses. One press is always exactly one charge, however long you lean on the button.

Measured by holding FIRE 2 down and writing down when the weapon actually went off:

| | the effect lasts | it goes off again every |
| --- | --- | --- |
| NITRO | 3 s | 2.8 s |
| SHIELD | 4 s | 3.8 s |
| BLOCKER | 5 s | 4.8 s |
| INVISIBLE | 5 s | 4.8 s |
| REPAIR | — | 0.4 s, and only while there is damage to patch |

Before, each of these also had a long wait of its own on top (the shield 9 s against a 4 s field, invisibility 11 s against 5 s), and nothing on the screen said so – the button simply went quiet for several seconds. Now there is nothing to show: what you can see on the car *is* the whole answer.

**THE SHIELD** is four seconds of peace. The field around the car **swallows absolutely everything thrown at you** — and always the whole hit, not just part of it (even a hit that would break the car to pieces scatters against the field). Not even the part of an attack that does no damage gets through:

| attack | what the shield does with it |
| --- | --- |
| VULCAN, BREAKER (bullets) | swallowed |
| PRISM (laser) | swallowed |
| PULSE (EMP) | swallows the hit **and the scrambled steering** |
| rocket, mine, balls | swallows the hit **and the knock-back from the blast** |
| hook | **does not catch** – it bounces off and reels back. And whoever latched on just before has their rope snapped by the shield coming up |
| volcanic bomb | swallows the hit and the launch into the air |
| a cloud of FUMES going up | swallows the hit **and the knock-back** – but the shield does not stop the cloud being lit |
| a crash from a rival | the bodywork stays intact (two cars shoving each other is physics, that still applies – and the attacker hurts themselves) |

Measured against every weapon separately (above without the shield, below with it): vulcan 70 → 0 hp, breaker 65 → 0, laser 90 → 0, EMP 22 hp and 1.5 s of jamming → 0 and 0, rocket 90 → 0, mine 70 → 0, balls 68 → 0, hook latches on → does not catch.

In the simulation it is a single place: all damage flows through `damage()`, and with the shield on it returns immediately and sends a `guard` event. Only the three paths that do not go through damage are handled separately: EMP jamming, the knock-back from a blast and the hook's catch.

**There are two things the shield does not stop.** The first is the **blocker** – whoever is behind somebody else's wall does not get past it, with or without the field (verified: a car with its shield on stayed 4 m behind the wall's owner). The second is **the track itself**: lava still burns (otherwise you could stand in the lava channel with the field on) and you can still drown. The shield is against attacks, not permission to drive where you cannot.

By itself it **does not help you forward at all**: it does no harm, it does not speed you up and it does not stop a rival. On screen it is a wire bubble around the car that pulses and **blinks in the last second**, so you can tell it is running out.

**THE BLOCKER** is the exact opposite – it does not protect, it **holds your position**. A wall goes up across the whole track behind the car and **travels with it**. Whoever is behind it does not get through: the wall takes away only the part of their speed with which they are gaining on it, so **they match the owner's pace and carry on behind them** – they do not come to a stop and are not bounced backwards.

**It can be switched on at any time**: on any track and on the open ground too. The only two things that stop it are a wall of yours that is still standing and an empty magazine – and the moment the five seconds are up you can raise the next one straight away.

The wall stands **4.2 m behind the centre of the car**, so just under two metres behind the rear bumper. It is deliberately that tight: if it stood further back, whoever is on your bumper right then would stay **in front** of it and sail past. This way it can be switched on at the last moment too. The only situation it does not save is a rival who is already **alongside you** – they are in front of the wall and the wall does not bring them back.

The geometry of the wall is in `game/barrier.ts` and it is used by **both the physics and the renderer**, so the wall really stands where you see it. Its width matches the roadway (the whole corridor in an open section), its height is 5 m – whoever flies higher after a jump goes straight over it. The window in which the wall catches a car widens by the distance the car covers in one frame, so **nobody shoots through the wall even with nitro on**.

Measured (bots driving themselves, the leader in a slower car and with a weaker bot, so a chaser would normally leave it standing):

| situation | result |
| --- | --- |
| no blocker | the chaser overtakes and is 160 m ahead after 6 s |
| with the blocker | nobody overtakes, they stay 4 m behind the owner |
| the blocker expires | the chaser overtakes and is 202 m ahead |
| three chasers at once | none of them gets past |
| switched on when the chaser is 3 m behind me | does not get past |
| a chaser with nitro (95 m/s) | does not get past, does not shoot through the wall |
| the chaser is already alongside me | gets past – the wall is behind them |

**INVISIBILITY** is the third of the quiet ones, and it works the other way round from the shield: the shield lets the shots come and swallows them, invisibility means they are never fired at all. For five seconds **the car is simply not there** – on everybody else's screen there is empty road where you are, with no car, no name tag, no headlights and no shadow, and **no dot on the minimap** either. In your own window you still see yourself, wrapped in a mint wire shell that blinks in the last second so you know how long you have left.

What follows from not being seen:

| | what invisibility does |
| --- | --- |
| the AI's aim | it does not pick you as a target at all, so the machine guns and the laser stop leading onto you |
| rockets | they do not lock onto you, and one already in the air that had you shakes off the lock and flies straight on |
| the hook | it flies straight through you. One that had already latched on **lets go** the moment you vanish |
| mines and balls | the bots stop laying them for you – they do not see anybody in the mirror |
| being chased | on the open ground nobody hunts you |

Measured on one car chased by a pack of four bots for 25 s with no crates on the track:

| the pack is firing | visible | invisible |
| --- | --- | --- |
| VULCAN | −287 hp (96 hits) | −97 hp (19 hits) |
| BREAKER | −318 hp (21 hits) | −97 hp (14 hits) |
| PRISM | −691 hp (13 hits) | −241 hp (5 hits) |
| rockets | 2 of them locked onto me | none locked on |
| the hook | caught me 6× | caught me 0× |
| mines | −139 hp | −4 hp |

**What it does not save you from.** Being unseen is not being untouchable, and that is the whole difference from the shield:

* **blind fire and crossfire.** A bot shooting at another bot does not stop firing because you are in the way – that is where the hits that still land come from. The same goes for your own tracers: you can fire while invisible, but the rounds leaving you are seen by everyone.
* **the EMP wave.** PULSE is a ring, not a shot, so it does not have to see anybody: measured, it jammed the steering for 1.7 s whether invisible or not.
* **everything lying on the track.** Mines and balls already poured out, and the crates, do not care – driving over one goes off as usual. Balls in particular were −85 hp visible and −75 hp invisible, because they lie across the whole road.
* **the blocker.** A wall is geometry: a car with invisibility on stayed 4 m behind its owner, exactly like a visible one.
* **the track itself.** Lava still burns and you can still drown. Invisibility is against being seen, not against the island.
* **being wrecked.** A wreck is always visible – whoever takes you down sees what they hit.

**THE C4** is the one weapon that works in two presses. You start the race with one charge and **every ammo crate adds another, up to three in the bag** – but **only one is ever armed at a time**: the first press drops the charge behind the car, the second sets it off, and only then does the next one come out of the bag. So a full bag means three blasts one after another, never three at once. A planted charge stays exactly where it was put: nothing drives it off, nothing times it out, and **no other explosion sets it off** – somebody else's rocket landing on it will not waste the charge. The second press is the one that matters.

While it is lying there, only you can see it: a column of light and a slowly turning marker stand over it in **your window and nobody else's**, the same way invisibility works in reverse. Your weapon box swaps its ammo count for a pulsing **SET**, and when there are spares left in the bag it reads **SET ×2** – the same on the phone, so the button never looks dead while a charge is waiting out there. Then you drive on and wait.

| | |
| --- | --- |
| blast radius | **130 m** – the circuits are about 570 × 340 m, so it really is a quarter of the map |
| damage | 550 at the middle, and the falloff is gentle enough that the heaviest truck in the game does not survive the far edge |
| what it does to a car | throws it and lifts it off the ground – cars go through the air, not along it |
| what stops it | the shield, and nothing else |

Measured by planting one charge and lining cars up at known distances from it:

| distance | car | health | thrown at |
| --- | --- | --- | --- |
| 10 m | BRUTE V8 | 120 → **wrecked** | 126 m/s |
| 40 m | DUNE RAT | 80 → **wrecked** | 176 m/s |
| 70 m | TITAN | 170 → **wrecked** | 65 m/s |
| 100 m | NEEDLE | 70 → **wrecked** | 131 m/s |
| 125 m | HAULER | 200 → **wrecked** | 36 m/s |
| 150 m | PIXIE | 85 → 85, untouched | – |
| 200 m | ROADKING | 100 → 100, untouched | – |

So everything inside the radius goes, and one step outside it nothing does. **Including you**: your own charge takes 40 % off you instead of the full amount, which still kills every car in the game from the middle of it, so the whole trick is to be somewhere else when you press the button. A car with its shield up at 20 m walked away without a scratch; invisibility did not help at all, because the blast does not need to see anybody.

**The explosion itself** is built in stages rather than scaled up from the ordinary one, because an explosion fifteen times the size of a rocket's does not look fifteen times better, it just looks wrong:

* **the core** goes white for a fifth of a second – three flashes, the widest of them as big across as the blast
* **the fireball** is a real sphere, not particles: it swells in under a tenth of a second, burns down white → yellow → orange → a dull red and drifts up as it dies, with a hundred and fifty fire particles thrown out ahead of it
* **the shock front** runs out to the full radius in about a second, as a ring on the ground and a low wall of lit dust standing on it, with six rings of dust let go one after another so it reads as a front and not a puff
* **debris** – a hundred and thirty embers thrown clear with gravity on them, falling back over the next two seconds
* **the stem and the cap** make the mushroom: the column is spawned over the first second, the head over the second one at the height the column has reached, and it is deliberately kept low. A cloud a hundred metres up is realistic and completely invisible from a car, and a mushroom nobody can see is no mushroom at all.
* **the scorch** stays. A burnt ring on the ground that fades over about half a minute, long after the smoke has gone.

On top of that: **every window whites out**, hardest for whoever was closest; the camera is thrown about for everyone within nearly twice the radius, not just those caught in it; and the sound is not a bigger bang but a longer one – the crack, then a wall of low noise rolling over you, then the ground still grumbling three seconds later.

The AI uses its weapon according to what it got: it sends a rocket at a target ahead, the hook at somebody pulling away (and further than 12 m, so it is worth it) and then stands on the brake to drag them back, it drops mines and balls only when somebody is sitting on its tail, it saves the repair for when it is below 45 % bodywork, it fires nitro on a straight, it switches the shield on only when it is taking hits (below 70 % bodywork or within 2.5 s of a hit), it raises the blocker only when somebody really is on its tail (within 26 m), it vanishes when it is being shot at or has somebody on its bumper, and it plants the C4 when somebody is close behind and then waits – it only presses the second time once a rival is within half the blast and it is itself more than three quarters of it away, because a bot blowing itself up is not clever, and with a spare in the bag it plants the next one the same way. Bots only get attacking weapons in the main slot – a bot that could only repair would bother nobody in a race.

### Two FIRE 2 weapons at once

Three cars (**RUST BOX**, **BUBBLE**, **SCRAPPER**) carry **two** FIRE 2 weapons instead of one. They pay for it in handling: in all four stat bars they are below the whole rest of the grid (3–5 out of 10), so they cannot win on speed – only on what they carry. In the data it is a single number: `secSlots: 2` in `content/cars.ts`.

What changes:

* **The car picker** shows a **2× FIRE 2** badge on these cars.
* **The FIRE 2 weapon picker** asks for two: on the phone they are added and removed by tapping (a third tap swaps the older one), on the PC the arrows move a cursor and `SPACE` adds or removes a weapon. You can only confirm with both.
* On the PC the picker is rebuilt for these cars, so it is obvious at a glance what is being chosen: the heading says **PICK TWO WEAPONS**, under the model there are **two boxes – LEFT HALF and RIGHT HALF** (exactly as they sit on the FIRE 2 button on the phone) and below them **a strip with the whole catalogue**. The chosen weapons light up in it and carry an `L` / `R` mark, the cursor has a white frame with an arrow.
* **The FIRE 2 button on the phone splits into two halves** – the first weapon on the left, the second on the right, each with its own ammo counter. This applies in both pad layouts (buttons and tilt) and only the half you are holding ever lights up.
* **On the keyboard** the second weapon is on `R` (the first stays on `E` / `F`).
* **The HUD on the PC** adds a second icon with a counter above the first.
* **An ammo crate** refills both weapons at once.

### Cars and driving

The cars differ enough to be noticeable in the very first corner:

| | best | worst |
| --- | --- | --- |
| speed | HYPERION 259 km/h | BUBBLE 162 km/h |
| cornering | DUNE RAT and NEEDLE | HAULER |
| armour | HAULER 200 | BUBBLE 62 |

**HYPERION** is the hypercar – the highest top speed and near the top in almost everything, paying for it
only with average armour. **NEEDLE** (the formula car) keeps up with it on a twisty track, but breaks after a few hits.

The key value is `steerRef` in `game/content/cars.ts`: **above this speed the car starts to understeer**.
A formula car still turns at two hundred, a truck just fights back in the same corner and runs straight – it has to brake
before the corner. A low `grip` (the muscle car, the hot rod) means the tail steps out; the car drifts beautifully,
but it runs wide in a corner.

More arcade touches: a slide that has started holds on for a while, full throttle at high speed unsettles the tail,
and as soon as you let go of the wheel the car straightens itself into the direction of travel (otherwise, with buttons
on a phone, getting out of a slide would be almost impossible).

**Crashes do not hurt.** The car only scrapes along the guardrails – it loses speed and scratches the paint, but not health.
A crash into another car mainly throws cars apart (a heavy TITAN throws a buggy across half the road) and takes only a few points of health.
You destroy with **weapons**, not by driving into walls.

## Project structure

```
server/index.ts              Express + Socket.IO + Vite; rooms, forwarding the inputs from the phones
server/net.ts                IP addresses for the QR codes (the card with the default gateway comes first)
client/index.html            the screen (PC / TV)
client/controller.html       the controller (phone)
client/public/               the controller's manifest and icons
client/src/shared/protocol.ts  messages between the screen and the controller
client/src/shared/mirror.ts    PC mode: what the screen sends a controller running on a computer
client/src/game/             pure game logic with no graphics
    content/tracks.ts        DATA: the list of tracks (new ones are added here)
    content/cars.ts          DATA: the list of cars (new ones are added here)
    content/guns.ts          DATA: the list of FIRE 1 weapons (new ones are added here)
    content/secondaries.ts   DATA: the list of FIRE 2 weapons (rockets, mines, repair, nitro)
    content/terrains.ts      DATA: the landscape under the track (height, surfaces, obstacles)
    cars.ts                  types for the cars, the colour palette
    guns.ts                  types for the FIRE 1 weapons (+ the beam rules)
    secondary.ts             types for the FIRE 2 weapons
    track.ts                 track geometry (the curve, the samples, the open sections)
    terrain.ts               the height field and the surfaces – shared with the renderer
    sim.ts                   physics, weapons, crates, laps, positions
    ai.ts                    the AI rivals
client/src/render/           Three.js (the world, car models, particles, textures, cameras, split screen)
    terrain.ts               the terrain mesh from the height field
    gunModel.ts              procedural models of the FIRE 1 weapons for the menu
    secModel.ts              models of the rocket, the mine and the balls (the menu and what lies on the track)
    showroom.ts              the garage for the car and weapon pickers + the previews for the phone
client/src/screen/           the screen on the PC (with ?pc it is PC mode instead)
    main.ts                  only the wiring: it creates the App, registers the screens, the main loop
    mirrorHost.ts            PC mode, the sending side: feeds the controllers running on a computer
    mirrorClient.ts          PC mode, the receiving side: draws the main screen's race here
    app.ts                   the shared context: graphics, sound, the background demo, switching screens
    session.ts               players and the connection to the controllers
    previews.ts              track previews (rendered once, then taken from the browser's storage)
    screens/lobby.ts         players joining
    screens/trackSelect.ts   the track picker (cards)
    screens/carSelect.ts     the car picker (a panel with a 3D car for every player)
    screens/weaponSelect.ts  the FIRE 1 and FIRE 2 weapon picker (one screen, two steps)
    screens/race.ts          the countdown, the race, the results
    hud.ts, audio.ts         the HUD and the sounds
client/src/controller/       the controller logic
scripts/simtest.ts           the simulation test without graphics
scripts/trackcheck.ts        a quick geometry check of the tracks (length, heights, slopes)
```

The game (physics and graphics) runs in the browser on the screen; the server only forwards messages.

**When the controller feels laggy, look for it in this order:** the screen's frame rate (the browser processes a packet between frames, so 30 fps = up to 33 ms extra, plus the rendering on top), the TV's mode (without "game mode" a television easily adds 50–150 ms), the phone's Wi-Fi (the radio's power saving) and only then the network itself – forwarding through the server takes 0.3 ms on localhost (measured over 300 packets: median 0.31 ms, 95 % under 0.57 ms).

### The path of an input from the phone (why the latency is low)

Controller → server → screen → simulation. Everything that could be cut was cut at every step:

1. **The phone computes in the sensor handler**, not in a timer – there is no waiting for the next tick between the movement and the send.
2. **An adaptive filter** (`deviceorientation`): it smooths hard at rest and opens up while moving. A jump to full lock is 90 % done in ~60 ms; with a real turn of the hand (~250 ms) it adds practically nothing.
3. **One small packet**: the whole controller state (steering, brake, three buttons) is packed into a single number (`packInput` / `unpackInput` in `shared/protocol.ts`) and sent as an `i` event – the packet is ~14 B instead of ~60 B and nothing is stringified. It is sent only on change; at rest a fallback keeps 8 packets/s, with the wheel turning fully ~40/s.
4. **Volatile emit**: a stale packet is dropped instead of queueing behind a newer one.
5. **Nagle switched off** on the server (`setNoDelay`) – otherwise TCP would merge small packets and add tens of ms. Compression is off too.
6. **The latency can be measured**: every second the phone sends a `ping`, the screen answers `pong` immediately (answered directly by `session.ts`, not by the game loop) and the latency in ms glows in the controller's bar – green up to 35 ms, amber up to 80, red above.
7. **The simulation takes the input at once**: `beforeStep` writes the car inputs in just before the physics step (at most one frame of delay) and with smooth steering (tilt) the wheel may turn at 24/s instead of 5/s, so the ramp that does the smoothing for the player with buttons does not add up to two tenths of a second.

### How it is extended

- **A new track:** another entry in `game/content/tracks.ts`. The card in the picker, the preview and the outline appear by themselves. The optional `elevation` adds height (the same count of numbers as `points`), `theme` picks the setting.
- **A new car:** another entry in `game/content/cars.ts`. It shows up in the car picker by itself – the 3D model, the tile on the phone and the stat bars are all computed from the data. The look is assembled by `shape` from parts, no model file is needed:

  | switch | what it does |
  | --- | --- |
  | `nose` | 0 the blunt nose of a van … 1 the low wedge of a supercar |
  | `spoiler` | 0 none, 1 a lip, 2 a big GT wing, 3 a swan-neck wing, 4 a tall straight wing on posts |
  | `flares` | flared arches (0–1) |
  | `intakes` | side intakes with louvres ahead of the rear wheels |
  | `scoop` | 1 a bonnet scoop, 2 a supercharger sticking out |
  | `splitter` | a front splitter and a diffuser with fins |
  | `sideExhaust` | a chrome pipe along the sill instead of rear exhausts |
  | `deckVents` / `roofScoop` | louvres on the engine cover / a spine from the roof onto the cover |
  | `rugged` / `bed` / `spare` | an off-road frame and light bar / a bed / a spare wheel |
  | `roofless` / `openWheels` | an open cockpit / wheels outside the body |
  | `lights` | `slim`, `round`, `quad`, `strip` |
  | `livery` | `center`, `twin`, `flash`, `none` (+ `liveryColor`) |
  | `rimSpokes`, `rimColor`, `rimCap` | the wheels: the number of spokes (many = thin ones), a colour from `RIM`, a centre cap in the car's colour |

- **Colours:** every car type has **its own fixed colour** (`color` in `content/cars.ts`) – the same for players and bots, so VIPER GT is always red, HYPERION light blue, HAULER white and so on. The colour belongs to the car, not the player: even if two players pick the same car, both race in the same colour (`carColor()` simply returns the type's colour). Who is who is told by the colour of the name above the car, the dot on the minimap and the frame in the HUD – that is `tagColor` (the player's slot colour from `PLAYER_COLORS`), which is separate from the paint colour. Alongside the main colour, every type has its own **second colour** (`accentColor`) and a list of parts that get it (`accent`: `hood`, `roof`, `flares`, `wing`, `mirrors`, `lower`, `bed`, `spine`) – PIXIE has a white roof like a Mini, SPECTER a black bonnet and roof, HYPERION a graphite spine (`spine` = the wedge on the bonnet + the engine cover, plus the roof). `finish` sets the paint finish (`gloss`, `matte`, `metallic`, `pearl`), `liveryColor` the stripe colour and `caliperColor` the colour of the brake calipers that show between the wheel spokes. The named colours are in `PAINT` in `game/cars.ts`.
- **The grille and the lights** sit on the raked front by themselves: `noseAt()` in `carModel.ts` computes the point and the rake of the nose, so even on a sharp wedge nothing sticks out of the body.
- **A new weapon:** another entry in `game/content/guns.ts`. It appears by itself in the picker on the PC and on the phone (the menu model is assembled from `shape`: the body, the barrel, a cooling shroud with holes, a muzzle brake, an ammo box, energy rings) and the simulation takes its numbers from it. `kind: 'bullet'` fires projectiles, `kind: 'beam'` charges and then holds a beam; `mount` says where the weapon sits on the car (`hood` = machine guns on the bonnet, `side` = cannons on the doors) and `twin: true` fires from both sides at once.
- **A new secondary weapon:** another entry in `game/content/secondaries.ts` – it appears by itself in the picker on the PC and on the phone. The behaviour differs by `id` (`rocket` flies forward and homes, `mine` stays lying, `ball` scatters and rolls, `hook` pulls on a rope); the menu model is in `render/secModel.ts`.
- **A new menu step:** a new file in `screen/screens/` (the same `Screen` interface as `weaponSelect.ts`) and one `app.register(...)` line in `main.ts`. The catalogue on the phone is generic – the grid with previews is built from `catalog` messages (`kind` says what is being picked), so for picking something else it is enough to send a different catalogue.
- **The track previews** are saved into the browser's storage. When you change the look of the game and want them regenerated, bump `PREVIEW_VERSION` in `previews.ts`.

## Other commands

| Command | What it does |
| --- | --- |
| `npm run dev` | the development server (Vite, code changes take effect at once) |
| `npm run test:sim` | runs AI races with every car on every track without graphics and checks that they finish |
| `npm run check:tracks` | prints the length, heights, largest slope and smallest section distance of every track |
| `npm run gen:elev` | recomputes the heights of the Cinder Bay track from the terrain (after the island's shape changes) |
| `npm run typecheck` | TypeScript type checking |
| `npm run build` + `npm run prod` | a build into `dist/` and running it without Vite |

In the browser console there is an `fbc` object for debugging (`fbc.sim`, `fbc.view`, `fbc.session.players`, `fbc.show('track')`).

## Status

Verified: the simulation test (the AI finishes every track), type checking, the game in Chrome (lobby, race, split screen, results), the controller with emulated touch including disconnecting and reconnecting, PC mode against a running main screen (menus, picking with the keyboard, a race, the results table), and the H key on both computers including through window resizes (the HUD stays within a pixel of its windows).
**Not verified:** a real phone, performance on a specific PC and `npm run build` / `npm run prod`.
The handling and the difficulty are tuned from the simulation only – the numbers are in `game/content/cars.ts` and at the top of `sim.ts`.

Also verified: invisibility, measured weapon by weapon against a pack of bots (the figures are in the table above) and checked on screen – the car is gone from the other windows and from the minimap, and shows only in its own window with the shimmer.

Ideas for further additions: a career mode and unlocking cars, more weapons, a day/night cycle, music, custom paint over the type's colour.

## Licence

AGPL-3.0-only – see the `LICENSE` file.
