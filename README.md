# Docktest · Parcel API

A working parcel API and an interactive guide to one question. What should the client do if the server creates a shipment but the response gets lost?

**[Open the playground](https://samuelnnorto-crypto.github.io/docktest-api/)** · [OpenAPI 3.1](openapi.json) · [Retry walkthrough](docs/retries.md) · [中文](#中文说明)

![Docktest showing a create request and its example receipt](docs/preview.png)

## Quick start

The hosted page runs an isolated in-memory service in your tab. To use the HTTP examples, run the local server with Node.js 22 or later. The server and browser use the same [service module](service.mjs).

```sh
git clone https://github.com/samuelnnorto-crypto/docktest-api.git
cd docktest-api
node server.mjs
```

Open [127.0.0.1:8787](http://127.0.0.1:8787/). No package installation is needed. The code samples target this local address. The cURL examples use POSIX shell quoting.

1. Click **Send request** twice. A fresh server returns 201 followed by 200 with the same ID and a replay header.
2. Change only the weight and send again. The key now identifies a different payload, so the service returns 409.
3. Select **Update state** and dispatch the parcel. Replay the first POST, then use **Get a parcel** to see why a creation receipt can differ from current state.
4. Run the 16 checks in a separate sandbox. Expand a row to compare the request, expected result and actual JSON.

## Interface

| Method and path | Purpose | Rules |
| --- | --- | --- |
| POST `/v1/parcels` | Create or retry | Supply `Idempotency-Key` and a JSON object |
| GET `/v1/parcels` | List the manifest | Optional `state` and `limit` from 1 to 20 |
| GET `/v1/parcels/{id}` | Read current status | A seeded ID is `PK-1043` |
| PATCH `/v1/parcels/{id}` | Dispatch, deliver or cancel | Send only the target `state` |

Queued parcels move to `in_transit` or `cancelled`. Only a parcel in transit can move to `delivered`. Repeating the current state is safe.

## Verification and limits

Run `node --test tests/http.test.mjs`. The suite opens an ephemeral HTTP port, replays 16 scenarios against it, checks declared statuses and covers concurrent retries, cancellation, body limits and independent sessions. The OpenAPI description has also been parsed with Swagger Parser and checked against the scenario responses using Ajv.

This is a fictional, disposable teaching service. The local process binds to IPv4 loopback. Each of up to 32 local demo sessions can hold 500 records. The optional `X-Demo-Session` header selects a namespace and provides no authentication. **Reset** clears the current demo. Stopping Node discards all records. The 8 KiB request limit applies to POST and PATCH. The example has no persistent store, carrier integration or production retry guarantee. Use sample data only.

IBM Plex fonts are bundled under their respective [Sans](fonts/ibm-plex-sans-LICENSE.txt) and [Mono](fonts/ibm-plex-mono-LICENSE.txt) licenses.

---

## 中文说明

**[打开中文沙盒](https://samuelnnorto-crypto.github.io/docktest-api/?lang=zh)** · [重试指南](docs/retries.md#中文说明) · [接口定义](openapi.json)

Docktest 用一个虚构的包裹系统演示幂等重试。网上的演示直接在当前标签页运行。要试用真实 HTTP 请求，使用 Node.js 22 或更新版本，在仓库目录执行 `node server.mjs`，再打开 [本地页面](http://127.0.0.1:8787/)。无需安装第三方包。

- 保持默认参数连续发送两次。第一次返回 201，第二次返回 200，包裹编号不变。
- 仅更改重量再次发送，观察重复使用同一幂等键为何会返回 409。
- 将包裹改为运输中，再次提交首次请求并按编号查询。对比原始回执与最新状态。
- 点击“运行 16 项检查”。检查使用独立沙盒，可逐项查看请求和响应。

使用 `node --test tests/http.test.mjs` 验证 HTTP 行为、并发重试、错误响应和会话隔离。网页与本地服务共用一份业务代码。数据仅存于内存，重置或关闭服务后清除。此项目仅供演示，未连接真实物流服务，不应输入真实订单或凭据。
