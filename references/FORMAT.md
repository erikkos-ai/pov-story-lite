# The POV story format - what makes it work

Studied from the top 3D POV choose-your-fate channels (a 50 s part with ~1.9M views, a 10-min compilation with ~0.5M)
and the AI-video "POV: you wake up as..." wave. Then made better on the points where they are weak.

## 1. Story shape (35-60 s per part)
| time | beat | in the-dare |
|---|---|---|
| 0-2 s | **Hook in your face.** A friend, very close, says something scary and urgent. Title "POV: ..." on top. | Milo: "Wait. Did you hear that?" |
| 2-4 s | **The scare.** One physical event + one sound. The camera whips to it with overshoot. | a locker slams down the hall |
| 4-8 s | **Context in ONE narrator line**, second person. Who, where, why you're here. | "Midnight. The old Kessler School. Jess bet you fifty bucks..." |
| 8-18 s | **Explore.** Walk, sweep the light left/right, friends talk. Heart-rate meter climbs. | Jess is livestreaming, points to the music room |
| 18-24 s | **Find the object.** Your hand reaches in and brings it to your face. | a photo in the open locker |
| 24-30 s | **The twist.** The object means something worse than it looked. | "That's... us. Someone took that five minutes ago." |
| 30-36 s | **Things get worse.** A second event + a resource dying. | the piano starts, the flashlight dies |
| 36-45 s | **The choice.** A friend says the two options out loud; a card shows 1 / 2. "Comment 1 or 2." | run for the exit / find who's playing |

Rules: one location per part, 2-3 characters max, every line drawable, no explaining the mystery. Part 2 opens with
a PART chip that names last part's winning choice ("PART 2 - YOU CHOSE: THE MUSIC ROOM").

## 2. Camera = your head
- First person ALWAYS. No cuts, no third-person shots, no orbit. Turns are head turns (yaw/pitch) with ease and,
  when startled, a 30-50 % overshoot that settles.
- Walk = bob + sway from distance walked, footsteps in sound. Standing = breathing. Fear = small tremble from smooth noise.
- Speed: max ~45 deg per 0.35 s unless it's a scare whip. The viewer must read where you look.

## 3. Your hands
- Both hands visible in the lower third most of the time, each with a job: flashlight (R), phone/photo/key (L).
- Grips change with the action: relaxed -> open (reach) -> pinch (grab) -> hold. Never the same pose for the whole part
  (the main weakness of the reference channel).
- Props are locked to the hand. Things you pick up come up to your face so the viewer can read them.

## 4. People
- Big readable cartoon faces: big eyes with lids, brows that act, a mouth that lip-syncs to the voice.
- They look AT YOU when they talk to you. Stand them 0.6-1.2 m away, face lit, in the middle 60 % of the frame.
- Each has a caption colour (Jess pink, Milo green, narrator white).

## 5. HUD (the series feel)
- Top-left PART chip. Top-right meters that MEAN something in the story (heart rate climbs with fear, flashlight drains
  and turns red). Centre captions 1-3 words in the speaker's colour, under the faces (y ~ 60 %).
- End card: the question + two numbered options + "Comment 1 or 2".

## 6. Sound
- Every voice line clean on top. A low drone bed ducked under speech. Footsteps, heartbeat (rate from the meter),
  one designed hit per event (slam, creak, paper, piano, flicker). Hallway reverb on effects.
- Silence before a scare is a tool: drop the bed 0.4 s before the hit.

## 7. Where we beat the competition
| they | we |
|---|---|
| hands in one pose | hands with grips and props that change on every action |
| murky colours | toon shading + flashlight beam + bloom, faces always lit |
| one voice or text only | a narrator + a different voice per character, real lip-sync |
| AI video: face drift, 6 fingers, camera leaves first person | code-rendered: same characters every frame, camera never leaves your head |
| paid tools $1-14 per video | free, runs on your own computer |
