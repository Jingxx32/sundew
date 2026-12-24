# Vocabulary connector

Lets Claude teach the leveled deck words in a chat and save each result to Sundew. It is a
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
4. In a new chat, turn the connector on and ask, for example, "Teach me 10 new B1 words from
   Sundew". When Claude asks to use "Record a word result", choose **Always allow**; otherwise it
   may ask after every word.

A connector added on the web also shows up in the mobile apps.

## What it can do

| Tool | Effect |
|------|--------|
| `get_words` | Reads due words, then new ones for a level |
| `record_word` | Rates one word (`again`, `hard`, `good`, `known`) with the site's own schedule |
| `get_progress` | Reads the totals per level |

A word counts once until it is due again, so repeated calls change nothing (`known` always
counts). To undo a rating, set the word's status on its deck page.

## Replace or turn off

- **Leaked key:** whoever has it can read the decks and change this user's word progress, nothing
  else. Set a new key in Vercel, redeploy, then remove the connector in Claude and add it again.
- **Off:** delete `VOCAB_CONNECTOR_KEY` in Vercel and redeploy. Every request then gets 401.

## Limits

- One user. Other people, and ChatGPT, need OAuth sign-in instead of the key; only
  `resolveConnectorUser` changes for that.
- Looked-up words (`user_vocabulary`) are not included.
- The Today heatmap does not count deck words, whether they are studied here or on the site.
- Claude's docs do not say whether custom connectors work in voice mode.

## Check it

```bash
curl -i -X POST https://sundew.jingxuanxu.com/api/mcp
```

401 means the route is live and refuses requests without a key.
