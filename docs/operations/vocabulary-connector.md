# Claude connector: vocabulary and speaking practice

Lets Claude teach the leveled deck words and the words saved in the notebook, and play the examiner for TCF speaking Tâche 2 and 3 in a
chat, and save the results to Sundew. It is a remote MCP server at `/api/mcp`, for one user,
identified by one private key. The `VOCAB_CONNECTOR_` settings cover both.

## Set up

1. **Key.** Two values are needed. The local `.env` holds both; a new key comes from
   `openssl rand -hex 32`.
   - `VOCAB_CONNECTOR_KEY`: the private key
   - `VOCAB_CONNECTOR_USER_ID`: the `users.id` whose words and speaking practice are read and saved
2. **Vercel.** Project settings, Environment Variables: add both for Production, then redeploy.
3. **Claude.** On the web or in the desktop app, open the connector settings and choose
   **Add custom connector**:
   - URL: `https://sundew.jingxuanxu.com/api/mcp` (exactly; the key is dropped on a redirect)
   - Sign-in method: API key, sent as `Authorization: Bearer`, with the key as the value
4. In a new chat, turn the connector on and ask, for example, "Let's study today's A1 words
   from Sundew". When Claude asks to use "Save word results", choose **Always allow**; otherwise it
   may ask after every lesson. Do the same for "Save speaking practice".

A connector added on the web also shows up in the mobile apps.

## What it can do

| Tool | Effect |
|------|--------|
| `get_words` | Reads the next lesson: new words of one level, saved words and due ones, in teaching order |
| `record_words` | Rates the lesson's words (`again`, `hard`, `good`, `easy`, `known`) with the site's own schedule |
| `show_pronunciation` | Shows a card in the chat with a play and a slow button for each word or sentence |
| `get_progress` | Reads today's count, the saved words still waiting and the totals per level |
| `get_speaking_task` | Reads one prompt of Tâche 2 or 3, by topic if asked, the least practised first |
| `record_speaking_practice` | Saves one finished speaking practice: goals met, up to three corrections, what to work on next |

If a tool is missing in Claude after a deploy, disconnect the connector there and connect it again.

**A day.** Settings, Daily words: 10 new words and at most 80 words in total unless changed there.
On top of the new words come 10 saved words (`SAVED_WORDS_PER_DAY` in `daily-plan.ts`). New words
come first, then saved words; old words fill the rest, and what does not fit waits. Words studied on the
site count too; words marked known do not. The day starts at midnight in the time zone set under
Study goal. In the chat the user can ask for more, for only review, or for other amounts;
an amount of saved words comes without new deck words unless both are asked for.

**A lesson** has about 15 words, at most 5 of them new or saved. Without a level it uses the level
studied last. How to teach is in the description of `get_words` (`src/lib/vocabulary/connector/server.ts`);
change it there.

**Saved words** are the notebook's vocabulary cards, expressions included, of any level and newest
first. Claude gets the sentence each one was met in and teaches the meaning it has there. A word that
is also in a deck uses the deck's schedule. Its rating moves the notebook card too, if that card is
due, so the site does not ask for the word again the same day; after that each keeps its own dates.
A card in no deck keeps the schedule it has on the site. Words dismissed or mastered on the site are
left out. Reading and grading are in `src/lib/vocabulary/saved-words.ts`.

**Pronunciation.** Claude shows the card for each new word, and for anything the user asks to hear.
Words play a human recording from Wikimedia (about 92% of the deck has one); the rest, and
sentences, use the device's own French voice. Nothing is generated, so it costs nothing. Cards
appear in Claude on the web, desktop and mobile; Claude Code gives a link to the recording instead.
The card is `src/lib/vocabulary/connector/pronunciation.ts`.

A word counts once until it is due again, so repeated calls change nothing (`known` always
counts). To start a word over, mark it Known on its deck page, then choose Learn.

Claude saves when the lesson is finished or the user stops. If the chat is closed before that, go
back to it and ask Claude to save the progress.

## Speaking practice

Untimed practice; the exam simulation belongs to the website. Ask, for example, "Let's practise
Tâche 3 about the environment" or "Give me a Tâche 2 prompt I already practised with you".

1. Claude shows the prompt and waits while the user prepares.
2. It plays the other person (Tâche 2) or an examiner who interrupts at least twice (Tâche 3).
   "Don't interrupt me today" turns the interruptions off.
3. It gives at most three corrections, has the user say the weakest part again, and saves.

There is no score or level, and no comment on pronunciation: Claude only sees text. How it behaves
is in the description of `get_speaking_task` (`src/lib/tcf-speaking/connector.ts`); change it there.
The goals are in `src/lib/tcf-speaking/practice.ts`.

A practice appears under Recent practice on the Speaking page, with its own page, and counts as
practised in the bank and on Today. Nothing of the conversation itself is saved. Saving the same
practice again replaces it. If the chat closes before saving, go back to it and ask Claude to save.

**By voice.** If Claude cannot reach Sundew in voice mode, ask for the prompt in text, do the
role-play by voice in the same chat, then switch back to text and ask Claude to save.

## Replace or turn off

- **Leaked key:** whoever has it can read the decks and the speaking prompts, read this user's saved
  words with their sentences and notes and what they should work on next in speaking, change their word
  progress, and add or replace speaking practice, nothing else. Set a new key in Vercel, redeploy, then remove the connector in Claude and add it again.
- **Off:** delete `VOCAB_CONNECTOR_KEY` in Vercel and redeploy. Every request then gets 401.

## Limits

- One user. Other people, and ChatGPT, need OAuth sign-in instead of the key; only
  `resolveConnectorUser` changes for that, plus the speaking prompts, which must then respect guest and
  member access.
- Words that were only looked up or marked, not added to the notebook, are not included; nor are
  grammar cards.
- Reviewing a deck word as a saved word on the site does not change its deck progress, so Claude may
  still teach it once.
- The Today heatmap does not count deck words, whether they are studied here or on the site.
- Claude's docs do not say whether custom connectors work in voice mode, or whether a card may play
  sound. The card was checked in a sandboxed frame with the same restrictions, not yet in Claude.

## Check it

```bash
curl -i -X POST https://sundew.jingxuanxu.com/api/mcp
```

401 means the route is live and refuses requests without a key.
