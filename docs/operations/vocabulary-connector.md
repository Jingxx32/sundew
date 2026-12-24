# Vocabulary connector

Lets Claude teach the leveled deck words in a chat and save the results to Sundew, one lesson at a time. It is a
remote MCP server at `/api/mcp`, for one user, identified by one private key.

## Set up

1. **Key.** Two values are needed. The local `.env` holds both; a new key comes from
   `openssl rand -hex 32`.
   - `VOCAB_CONNECTOR_KEY`: the private key
   - `VOCAB_CONNECTOR_USER_ID`: the `users.id` whose words are read and graded
2. **Vercel.** Project settings, Environment Variables: add both for Production, then redeploy.
3. **Claude.** On the web or in the desktop app, open the connector settings and choose
   **Add custom connector**:
   - URL: `https://sundew.jingxuanxu.com/api/mcp` (exactly; the key is dropped on a redirect)
   - Sign-in method: API key, sent as `Authorization: Bearer`, with the key as the value
4. In a new chat, turn the connector on and ask, for example, "Let's study today's A1 words
   from Sundew". When Claude asks to use "Save word results", choose **Always allow**; otherwise it
   may ask after every lesson.

A connector added on the web also shows up in the mobile apps.

## What it can do

| Tool | Effect |
|------|--------|
| `get_words` | Reads the next lesson of one level: new words mixed with due ones, in teaching order |
| `record_words` | Rates the lesson's words (`again`, `hard`, `good`, `easy`, `known`) with the site's own schedule |
| `show_pronunciation` | Shows a card in the chat with a play and a slow button for each word or sentence |
| `get_progress` | Reads today's count and the totals per level |

**A day.** Settings, Daily words: 10 new words and at most 80 words in total unless changed there.
New words come first, old words fill the rest, and what does not fit waits. Words studied on the
site count too; words marked known do not. The day starts at midnight in the time zone set under
Study goal. In the chat the user can ask for more, for only review, or for other amounts.

**A lesson** has about 15 words, at most 5 of them new. Without a level it uses the level studied
last. How to teach is in the description of `get_words` (`src/lib/vocabulary/connector/server.ts`);
change it there.

**Pronunciation.** Claude shows the card for each new word, and for anything the user asks to hear.
Words play a human recording from Wikimedia (about 92% of the deck has one); the rest, and
sentences, use the device's own French voice. Nothing is generated, so it costs nothing. Cards
appear in Claude on the web, desktop and mobile; Claude Code gives a link to the recording instead.
The card is `src/lib/vocabulary/connector/pronunciation.ts`.

A word counts once until it is due again, so repeated calls change nothing (`known` always
counts). To start a word over, mark it Known on its deck page, then choose Learn.

Claude saves when the lesson is finished or the user stops. If the chat is closed before that, go
back to it and ask Claude to save the progress.

## Replace or turn off

- **Leaked key:** whoever has it can read the decks and change this user's word progress, nothing
  else. Set a new key in Vercel, redeploy, then remove the connector in Claude and add it again.
- **Off:** delete `VOCAB_CONNECTOR_KEY` in Vercel and redeploy. Every request then gets 401.

## Limits

- One user. Other people, and ChatGPT, need OAuth sign-in instead of the key; only
  `resolveConnectorUser` changes for that.
- Looked-up words (`user_vocabulary`) are not included.
- The Today heatmap does not count deck words, whether they are studied here or on the site.
- Claude's docs do not say whether custom connectors work in voice mode, or whether a card may play
  sound. The card was checked in a sandboxed frame with the same restrictions, not yet in Claude.

## Check it

```bash
curl -i -X POST https://sundew.jingxuanxu.com/api/mcp
```

401 means the route is live and refuses requests without a key.
