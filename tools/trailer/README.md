# The trailer

The trailer is the game itself, played by a script and filmed frame by frame. Nothing is captured from a screen: the
page runs on a clock that `film.mjs` turns, one sixtieth of a second at a time, so it comes out smooth on any machine
and the same every time.

```sh
node tools/trailer/film.mjs --scout             # four stills of every shot, work/trailer/scout_*.jpg
node tools/trailer/film.mjs --scout 09_fight    # or of one
node tools/trailer/film.mjs                     # film every shot that has no take yet (or the ones named)
node tools/trailer/film.mjs --cut               # join the takes, render the sound: work/trailer/trailer.mp4
```

It needs Chromium, ffmpeg and the game's own `assets/art`. Without a free graphics card, set `GPU=0`.

| File | What |
|---|---|
| `shots.mjs` | the shots in order, their captions and what happens in them; the plan of the music |
| `stage.mjs` | the director in the page: floors, creatures, camera, captions, paintings, and the score |
| `film.mjs` | the browser, the clock, the camera and the cutting table |

To change the trailer, edit `shots.mjs`, delete that shot's take in `work/trailer/takes` and run the last two lines
again. A shot's length is a whole number of bars of the music, so that the cuts fall on the beat. The music and the
sounds are the game's: `score` in `stage.mjs` renders them from the log every take leaves beside it.

`work/` is not part of the repository. Delete it when the film is finished.
