# How hot is your car? (`/hot`) and the drag race (`/race`)

## Voting
Two cars, tap the hotter one. One competition a month (`public/contest.js`); the first runs from launch to the end of
January 2027. Two boards that never mix: **Real cars** (photos) and **Dream builds** (AI pictures from `/garage`). 3D studio
builds stay in `/community`. No prize: a prize would need competition rules and terms.

- Uses the tables that were already there (`community_builds`, `community_likes`). A vote is a like. **No SQL to run.**
- One vote per account per car, never for your own. Anyone can play without an account; those votes wait in the browser
  (`moddiy:votes`) and count when they log in.
- `picks.contest.kind` is `real` or `ai`. Pairs show each car once, so every car gets a similar number of looks.

## Entering, and checking entries
1. On the device: shrunk, location data removed, people blurred where the detector finds them, the owner covers the plate or
   says there is none (`public/diary-photo.js`). The server refuses an entry without that.
2. It is stored hidden with no `hidden_by`, which means **waiting**. Nobody else can see it.
3. The site owner (an account in `OWNER_EMAILS`) opens `/hot`, sees "Waiting for you to check", and puts it up or refuses it. An email
   goes to the owner if `RESEND_API_KEY` is set.

If `OWNER_EMAILS` is not set, entries wait for ever.

## Drag race
A quarter mile, side on. Go on green, change gear in the green. Every car is the same (`public/race-sim.js`), so times
compare fairly. Around 11.7 seconds plus your reaction is the best possible. "Dare a friend" shares `/race?t=<ms>&car=<name>`.
Times live in the browser and the link, so there is no leaderboard: a time sent by a browser can be faked.
