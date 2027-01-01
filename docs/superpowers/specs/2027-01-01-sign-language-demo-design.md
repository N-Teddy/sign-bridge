# Two-way sign language demo: design

Date: 2027-01-01. Status: approved by the owner on 2027-01-01 (spoken approval on a voice call).

Lines marked **(my call)** were decided by Claude and not yet confirmed by the project owner. Everything else is what the owner said.

## Why

A deaf guest spoke at a workplace fireside chat in Cameroon about the barriers deaf people face and about how sign languages differ by region and country. He raised the idea of an app that lets deaf and hearing people communicate without an interpreter. This project is a first attempt at that app.

The first version is a demo. Its job is to show how possible this is and how good it can be. After that the owner wants to improve it: more usable, free to use, and easier for deaf people and other users to reach. ("More free" came through a voice transcript and may mean something else; confirm.)

## What the demo does

One screen on a phone, passed between or placed between two people.

```
+----------------------------------+
|  HEARING PERSON SAYS             |
|  [ avatar signing ]              |
|  "where is the meeting room"     |
|            ^ current word        |
+----------------------------------+
|  DEAF PERSON SIGNS               |
|  [ camera view ]                 |
|  "HELLO  MY  NAME  T-E-D-D-Y"    |
|  [ keyboard ]   [ read aloud ]   |
+----------------------------------+
```

- **Speech to sign.** The hearing person talks, in English or French. Their words appear as text, and a 3D avatar signs them as they are spoken. A switch on the screen sets which language is being spoken. **(the switch is my call)**
- **Sign to text.** The deaf person signs to the camera. Recognised signs appear as text and can be read aloud.
- **Keyboard fallback.** The deaf person can type when the camera does not recognise a sign. **(my call)**

## Goals

- Both directions work in one conversation, live, on an ordinary phone.
- The demo shows that both directions work technically. The owner has no deaf signer to test with yet, so whether deaf people can follow the avatar is not known at the end of the demo. That test is a separate later step, and it is the real verdict. **(my call)**
- The way signs get into the avatar works for any recorded signer, so Cameroonian signs can be added later without rebuilding.

## Not in the demo

- Proper sign language grammar. The avatar signs word by word, with no facial grammar.
- Free-flowing signing. The camera recognises one sign at a time from a fixed list.
- Cameroonian signs. These come after the demo.
- App store release, accounts, offline use, saved conversations.

## What would make it a failure

- Hearing people are impressed but deaf signers cannot understand the avatar.
- It is described as understandable to deaf people before any deaf signer has tested it.
- It is presented as a replacement for interpreters. It is not one.
- Signers' video is used without their consent.

## Constraints

- **Spoken languages: English and French.** Both from the start.
- **Not commercial.** The app will not be sold or earn revenue.
- **No deaf signer available** to test or to record signs, for now.
- **Sign language: American Sign Language first. (my call)** ASL has the most free data. Cameroonian Sign Language is reported to be strongly influenced by ASL, with French influence and local signs, so ASL work should carry over better than French Sign Language would. The guest should confirm this for his region.
- **Dataset licences.** The two main ASL datasets (ASL Citizen, WLASL) allow research and non-commercial use only. ASL Citizen forbids redistributing the data or modified versions of it. WLASL was scraped without signer consent; prefer ASL Citizen.
- **Consequence (my call):** being non-commercial satisfies part of those licences, but not the ban on passing on material made from the data. So anything made from those datasets (the trained recogniser, any avatar clip traced from their videos) runs only on the team's own phones, shown in person. It is not sent to anyone by link. Before the app is opened to the public, avatar signs must come from signers the project records itself, with consent, or from data whose owner has agreed.
- **Where demo signs come from (changed 2027-01-01, at the owner's request not to record them):** the clips are traced by computer from the ASL Signbank videos of fluent signers (CC BY-NC-SA 4.0). That licence allows non-commercial re-use and changes, if each video is credited and linked and our clips are shared under the same licence. The app links to a credits page with every source. The videos themselves are not in the app. Limits: the app must stay non-commercial while it uses these clips; no deaf signer has checked the avatar; and the signers agreed to appear in a public dictionary, not specifically to be turned into an avatar, so ask the Signbank team before opening the app to the public. The clip maker stays, for the Cameroonian signers later.
- **Where the camera's examples come from (2027-01-01):** traced hands from PopSign ASL v1.0 (Georgia Tech, CC BY 4.0, credited on the credits page), which covers 17 of the 50 signs; the other 33 are compared with their one dictionary clip. Nothing from ASL Citizen or WLASL is used.
- **Which language is spoken (2027-01-01):** in Chrome on a computer, an English and a French recogniser listen to the same microphone and the words decide which one understood. Phones and other browsers listen in the language of the EN/FR button.
- **Devices (my call):** Chrome on Android, on a mid-range phone with a live connection. iPhones and offline use are out of scope for the demo.
- **Turn-taking (my call):** only one direction runs at a time. The camera recogniser is active on the deaf person's turn and the avatar on the hearing person's turn, so the phone is never running both.
- **Privacy.** Camera video is processed on the phone and never uploaded. Say plainly in the app if speech audio goes to an outside service.
- **Cost.** No paid services required to run the demo. **(my call)**
- **Development machine.** The owner builds on one laptop: Lenovo ThinkPad, Intel Core i5-8365U (4 cores), 8 GB memory, Intel UHD 620 graphics with no separate graphics card, built-in camera and microphone. The internal drive (C:) has 10 GB free. The project sits on D:, a 500 GB hard drive connected by USB, with 275 GB free. Node 24, git and uv are installed; Python, ffmpeg and Blender are not.
- **Consequences of the machine (my call):**
  - The recogniser is trained on tracked hand and body points, never on raw video, and on only the signs in the demo list. Anything that needs a graphics card runs on a free cloud notebook or is left out.
  - The full ASL Citizen download is 42.8 GB of video. It goes on D:, and only the videos for the chosen signs are processed. Check first whether Google's 250-sign Kaggle set, which is already tracked points, can be used instead; its licence is not yet confirmed.
  - Python, package caches and all data go on D:, because C: is nearly full.
  - The project needs git and an off-machine copy, because it lives on a removable drive.

## Approaches considered

1. **Web app in the phone browser (chosen, my call).** Nothing to install, one version for every phone, shared by link. Camera tracking, the sign classifier and the 3D avatar all run in the browser. Weaker on old phones and needs a connection to load.
2. **Mobile app (Flutter or React Native).** Better camera access, can work offline, can go in app stores. Slower to get to a demo, and the 3D avatar and sign recognition are harder to fit in. This is the likely second stage, when reach matters.
3. **Build on an existing open-source translator (sign.mt).** A lot already works. It is a large codebase that is hard to bend toward word lists and Cameroonian signs chosen by this project. Use it as a reference, not a base.

## How it is built **(all my call)**

- **Speech to text:** the browser's built-in speech recognition, which gives words as they are spoken.
- **Text to signs:** drop words ASL does not sign (a, the, is; le, la, est), reduce words to their base form (running to run; courir for cours), match known phrases (thank you; s'il vous plaît), and fingerspell anything not in the library. English and French each have their own word list, and both point to the same signs.
- **Sign library:** the alphabet plus a first list of 50 signs, growing toward about 300, chosen around a few everyday scenes: greetings, introductions at work, asking for directions or help. The demo is ready to show at 50.
- **Making a sign:** take a video of a person signing, track hands, body and face with MediaPipe, and turn that movement into an animation clip the avatar plays. The same tool will later take videos of Cameroonian signers.
- **Avatar:** a rigged 3D character in three.js playing those clips in sequence, with the current word highlighted in the caption.
- **Sign recognition:** MediaPipe tracks the hands and body in the browser. A small classifier, trained separately in Python on ASL Citizen, recognises the alphabet and about 100 signs from the same scenes.

## Order of work

0. **Spike.** Put 10 signs through the video-to-avatar tool and compare each avatar sign side by side with its source video. If the hand shapes and movement do not match on a 3D character, fall back to a simpler drawn figure that follows the tracked movement directly. This is the biggest risk, so it goes first.
1. Speech to avatar, English then French.
2. Signs to text.
3. One conversation screen. The demo ends here.
4. Test with at least three deaf signers and record which signs failed. **(my call)** This needs contacts the owner does not have yet; the fireside chat guest is the first person to ask.
5. Cameroonian signs, recorded with local signers region by region.

## Assumed, not confirmed

- No fixed date for the demo.
- The owner builds it in this project with Claude.

## Left to the builder

Web framework, classifier design, which avatar model, the exact sign list, hosting, and how the avatar blends from one sign into the next.

## Sources

- Cameroon sign languages: https://sk.sagepub.com/ency/edvol/embed/the-sage-deaf-studies-encyclopedia/chpt/sign-language-africa and https://glottolog.org/resource/reference/id/548085
- ASL Citizen licence: https://www.microsoft.com/en-us/research/project/asl-citizen/dataset-license/
- WLASL terms: https://huggingface.co/datasets/Voxel51/WLASL
- sign.mt: https://arxiv.org/html/2310.05064v2
