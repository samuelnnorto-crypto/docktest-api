# Recover a receipt after a timeout

Suppose a warehouse client posts a parcel and loses its connection. A timeout leaves the outcome unknown. Retrying with a freshly generated key can be the wrong recovery strategy.

**[Try the scenario](https://samuelnnorto-crypto.github.io/docktest-api/)** · [Field definitions](../openapi.json) · [中文](#中文说明)

## 1. Save a key before sending

Start `node server.mjs` from the repository root. Use the following request in a POSIX shell. Keep the key with the original job record.

```sh
curl -i -X POST http://127.0.0.1:8787/v1/parcels \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: dispatch-82' \
  --data-binary '{"reference":"ROSE-82","destination":"HKG","weight_g":740}'
```

On a fresh instance the response has status 201.

```json
{"id":"PK-1044","reference":"ROSE-82","destination":"HKG","weight_g":740,"state":"queued"}
```

## 2. Reuse the key and the values

Imagine the 201 never reached you. Run the same command again. The server replies with 200 and `Idempotency-Replayed: true`. The ID is still `PK-1044`. Reordering JSON fields also succeeds. Changing a value produces a conflict.

| Result | Interpretation | Next action |
| --- | --- | --- |
| 200 with replay header | The original create succeeded | Keep its ID and fetch current state |
| 409 `key_reused` | This key belongs to different values | Compare against the original job before deciding |
| 409 `duplicate_reference` | Another key already registered that reference | Reconcile with existing records |
| 422 `invalid_weight` | The integer weight must be 1–30,000 grams | Fix the input before trying again |

## 3. Read current state separately

```sh
curl -i -X PATCH http://127.0.0.1:8787/v1/parcels/PK-1044 \
  -H 'Content-Type: application/json' --data-binary '{"state":"in_transit"}'
curl -i http://127.0.0.1:8787/v1/parcels/PK-1044
```

Both calls now show `in_transit`. Repeating step 1 still returns the saved `queued` receipt. This distinction lets clients recover the result of a specific operation without treating a historical response as a live tracking update.

This demo keeps receipt keys in memory. Restarting the server clears them. A durable service would need to persist the receipt and the state change atomically and define how long keys remain valid.

---

## 中文说明

客户端提交发货请求后断线，无法判断服务端是否已经创建包裹。首次请求前就保存幂等键和订单信息。遇到超时，用原键和原值重试。

1. 在仓库根目录启动 `node server.mjs`，执行第一段 cURL。全新服务返回 201 和 `PK-1044`。
2. 重复同一请求，返回 200 和重放标记。调整字段顺序不会影响结果。改动重量但复用旧键，服务会返回 `409 key_reused`。应先核对原始任务。
3. 使用最后一段命令把包裹改为运输中并查询。查询显示最新状态，重放创建请求仍返回初始状态 `queued`。

此示例仅在内存中保存回执，重启后即丢失。实际系统需要原子保存业务变更和回执，并约定幂等键的有效期。
