# Check and reply to conversations from Claude, ChatGPT and Cursor

quiry provides an MCP server. Connect it to an AI tool and you can read and reply to conversations inside that tool. Claude Code is the only tool whose connection steps are confirmed so far. I will add the others to this chapter as they are confirmed.

## Tools with confirmed steps

| Tool | Status | How |
|---|---|---|
| Claude Code | Connect with a command | Steps below |
| Claude, ChatGPT and Cursor apps | Unconfirmed | No connection result yet |

## Connect Claude Code

1. In the console, open **Settings**, then **API tokens**, and create a token. Give it only the permissions needed to read and reply to conversations. The steps are in [API tokens and MCP](/docs/tokens).
2. Under **MCP connection**, choose **Copy command**.
3. Replace `<token>` with the token you created and run it in a terminal.

```
claude mcp add --transport http quiry https://quiry.me/api/mcp --header "Authorization: Bearer <token>"
```

After connecting, tell Claude Code something like "show me quiry's open conversations". What it can do is limited to the permissions you gave the token.

## Other tools

The MCP address is `https://quiry.me/api/mcp` and the token goes in an `Authorization: Bearer` header. Apps that connect through sign-in instead of a token appear under **Connected apps** in [API tokens and MCP](/docs/tokens). Each tool has its own connection screen, so I will add a tool to the table above only once its connection is confirmed.

> Treat a token like a password. Do not paste it into a repository or a chat.

Next is [Policies and data](/docs/legal).
