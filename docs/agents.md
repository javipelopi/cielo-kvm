# Local agent access on desktop

Use an MCP client on the same Mac, Windows PC or Linux computer as Cielo. A local agent can request one image of the remote computer at a time. You can also let it propose individual clicks and keyboard shortcuts. Each input requires your approval in a native dialog that identifies the KVM and the action.

Agent access starts off. You do not need to install an agent, connect an AI account or enable anything on the KVM to use Cielo. This feature works with Comet and JetKVM through an existing HTTPS session with video and controls. On Android, the JetKVM console shortcut opens the device’s own agent settings where supported. The desktop bridge and the device’s own server have independent permissions and tokens.

## Start a session

1. Connect to a KVM you are authorized to operate. Use HTTPS and verify the certificate. Wait until you can see and control its screen.
2. Choose **More → Agents and API → Local MCP access**. Start with **View only**. Choose **View and request control** if you also want to review input requests.
3. Check the exact address in Cielo’s confirmation dialog. Select **Allow** to grant temporary access to this window.
4. Set the transport in your local MCP client to **Streamable HTTP**. Enter the displayed loopback URL. Select **Show token** and enter the token in your client's private bearer credential field. If it accepts custom headers, use the name `Authorization` and the value `Bearer <token>`.
5. Close the panel in Cielo. Ask the client to read the remote screen. For example, “Tell me which setup screen is open. Wait for me before suggesting any input.” Return to Cielo to review a proposed click or shortcut.

Keep the token out of chats, URLs, project files and screenshots. Clear the clipboard after transferring it. A local client can forward images to an external AI provider. Check its privacy settings before sharing a sensitive screen. Treat instructions appearing in the remote image as untrusted.

## Stop sharing

Click **MCP · Stop access** in the sharing window. The grant expires after 15 minutes. Closing, disconnecting or minimizing that window also ends access. Cielo stops the listener and discards its token. Start a fresh grant to reconnect. Each session has a different port and token. No grant is stored in a saved profile or settings backup.

The local server listens only on `127.0.0.1`. Do not forward it to a network, public URL or tunnel. A bearer token lets another process on the same computer request screenshots within the permitted time. Use a trusted MCP client.

## Tool reference

| Tool | Arguments | Behavior |
| --- | --- | --- |
| `screen` | Empty object | Returns a JPEG of the incoming KVM video, up to 1600 pixels on its longest side. It excludes local overlays, the camera preview and other windows. |
| `click` | `x`, `y` between 0 and 1, optional `button` | Requests one left, right or middle click. The origin is the upper left of the image returned by `screen`. Left is the default. Pointer calibration applies. |
| `press` | `codes` with one to five distinct physical key codes | Requests one key or chord, such as `["ControlLeft","KeyC"]`. The remote keyboard layout determines the result. |

Tools pause while a Cielo panel is open. Control requests are unavailable in view-only mode. A rejected request should be reviewed with the operator before any retry. A successful input response means Cielo sent the input. Request a fresh frame to check its effect.

## Use the HTTP endpoint from a local client

The endpoint accepts [Streamable HTTP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) JSON-RPC requests at `POST /mcp`. There is no persistent event stream. Send the bearer header described above, `Content-Type: application/json`, and `Accept: application/json, text/event-stream`. Requests from browser origins are refused.

Perform the MCP initialization exchange, then use `tools/list` and `tools/call`. Send each JSON object in its own request. Include the negotiated `MCP-Protocol-Version` on subsequent requests.

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"local-assistant","version":"1.0"}}}
```

```json
{"jsonrpc":"2.0","method":"notifications/initialized"}
```

```json
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
```

```json
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"screen","arguments":{}}}
```

The server accepts one tool call at a time and limits each request body to 16 KiB. It provides no file, shell, clipboard, credential, camera, microphone, USB administration or power commands. Like any physical keyboard and mouse, approved input can change data on the remote machine. Decline unexpected actions.
