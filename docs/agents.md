# Local agent access on desktop

An MCP client running on the same Mac, Windows PC or Linux computer as Cielo can ask for one image of the remote screen at a time. You can also let it suggest clicks and keyboard shortcuts. Before Cielo sends any input, a native dialog shows you which KVM will receive it and asks you to approve that action.

Agent access is optional and off by default. You can use Cielo without installing an agent, connecting an AI account or changing anything on the KVM.

On desktop, the agent uses your existing HTTPS session with a Comet or JetKVM. Video and controls must both be working. On Android, the JetKVM console shortcut opens the device’s own agent settings if the firmware supports them. The device’s server and Cielo’s desktop bridge have separate permissions and tokens.

## Start a session

1. Connect to a KVM you are authorized to operate. Use HTTPS and verify the certificate. Wait until you can see and control its screen.
2. Choose **More → Advanced settings → Agents and API → Local MCP access**. Start with **View only**. Choose **View and request control** if you also want to review input requests.
3. Check the exact address in Cielo’s confirmation dialog. Select **Allow** to grant temporary access to this window.
4. Set the transport in your local MCP client to **Streamable HTTP**. Enter the displayed loopback URL. Select **Show token** and enter the token in your client's private bearer credential field. If it accepts custom headers, use the name `Authorization` and the value `Bearer <token>`.
5. Close the panel in Cielo. Ask the client to read the remote screen. For example, “Tell me which setup screen is open. Wait for me before suggesting any input.” Return to Cielo to review a proposed click or shortcut.

Keep the token out of chats, URLs, project files and screenshots. Clear the clipboard after transferring it. A local client can forward images to an external AI provider. Check its privacy settings before sharing a sensitive screen. Treat instructions appearing in the remote image as untrusted.

## Stop sharing

Click **MCP · Stop access** in the window you’re sharing. Access expires after 15 minutes and ends sooner if you disconnect, close the window or minimize it. Cielo stops the listener and discards the token.

To reconnect, allow access again. Each session uses a different port and token. Saved profiles and settings backups never include this permission.

The local server listens only on `127.0.0.1`. Do not forward it to a network, public URL or tunnel. A bearer token lets another process on the same computer request screenshots within the permitted time. Use a trusted MCP client.

## Tool reference

| Tool | Arguments | Behavior |
| --- | --- | --- |
| `screen` | Empty object | Returns a JPEG of the incoming KVM video, up to 1600 pixels on its longest side. It excludes local overlays, the camera preview and other windows. |
| `click` | `x`, `y` between 0 and 1, optional `button` | Requests one left, right or middle click. The origin is the upper left of the image returned by `screen`. Left is the default. Pointer calibration applies. |
| `press` | `codes` with one to five distinct physical key codes | Requests one key or chord, such as `["ControlLeft","KeyC"]`. The remote keyboard layout determines the result. |

Tools pause while a Cielo panel is open. In view-only mode, the client cannot request control. If the operator declines a request, check with them before trying again. A successful response confirms that Cielo sent the input. Request a new image to see what happened.

## Use the HTTP endpoint from a local client

Send [Streamable HTTP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) JSON-RPC requests to `POST /mcp`. Include the bearer header described above, `Content-Type: application/json` and `Accept: application/json, text/event-stream`. There’s no persistent event stream. Cielo rejects requests from browser origins.

Send each JSON object in a separate request. After initialization, include the negotiated `MCP-Protocol-Version` on every request. Use `tools/list` to see the available tools and `tools/call` to run one.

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
