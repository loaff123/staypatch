# StayPatch

[Open StayPatch](https://loaff123.github.io/staypatch/) · [简体中文](#简体中文)

An eight-night request fits the lodge every night. Room 1 is booked for the first four nights and room 2 for the last four. Is it worth reshuffling existing bookings to give the new guest a single room?

In the [example](examples/lodge.json), both lowest-cost one-room plans reassign Ash. One also reassigns Elm, the other Cove. Each costs four points. A switch from room 2 to 1 before night 6 leaves every original assignment intact. Ask the guest first.

## Try it

Run `node cli.mjs demo` offline with Node 24. For the calendar, serve this directory with `python3 -m http.server 3000 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:3000/). Compare Original and Proposed, then select Night 6. Select any booking for eligibility and weight. In Edit stays, change Ash’s last field to `1` to lock it. The one-room minimum rises to 10 points. Example restores the calendar. Refresh discards edits.

```sh
node cli.mjs plan examples/lodge.json > ../plan.json
node cli.mjs verify examples/lodge.json ../plan.json
node cli.mjs csv examples/lodge.json 4 > ../rooms.csv
node --test test.mjs
node exhaustive.mjs
python3 -I -B reference.py
node benchmark.mjs > ../benchmark.json
```

### Input and output

```json
{"rooms":2,"nights":4,"stays":[["A",1,3,1,2,[1]],["B",3,5,2,1,[2]]],"request":[1,5,[1,2]]}
```

This returns only one feasible option, index 2, with rooms 2 → 1 before night 3 and cost 0.

- Use 2–6 numbered rooms, 1–42 nights and up to 120 existing bookings. Each row holds code, arrival, checkout, original room, weight (1–999), eligible rooms. The request holds arrival, checkout, eligible rooms. Arrival is inclusive, checkout exclusive, up to nights + 1. Original bookings must be conflict-free.
- Room lists are strictly increasing, including the original room if applicable. A singleton locks an assignment. The editor uses joined digits such as `135` for rooms 1, 3 and 5. Use anonymous, unique, case-sensitive ASCII codes of 1–12 characters starting with a letter, followed by letters, digits, hyphens or underscores. CLI files use plain UTF-8 up to 1 MiB, literal strings, unique keys and decimal integers.
- Option 0 keeps one room. Index k > 0 requires a different room from night arrival + k. Each original booking stays in one room for its entire stay. Each option minimizes the sum of weights of changed assignments, then the number changed. The guest’s own move has no assigned price.
- [Results](evidence/plan.json) include the input and one assignment per feasible option. Null means infeasible. The decimal string count includes all optimal complete room assignments for that option. The lists must and may give zero-based row indices changed in every optimum and in at least one optimum, respectively. CSV shows one proposal and each row’s status across ties. Import the ID column as text. Verify compares the exact generated JSON bytes including key order and final newline. The separate Python oracle checks small cases independently.

On 576 synthetic calendars, full reassignment found 332 continuous fits. Moving only directly displaced bookings found 252, including 17 with higher cost. Full search takes longer. See the [report](REPORT.md) for sampling, counterexamples, budgets and browser checks.

**Limits.** Use for small pre-arrival planning. Check consent, accessibility, cleaning and operational constraints yourself. No booking system connection, personal data required or field validation. Calculations run in memory. Downloads contain all codes and dates. MIT license.

## 简体中文

旅舍连续八晚都有空房，前四晚 1 号房被占，后四晚 2 号房被占。要让新客住同一间，原排房要改几笔？

在[示例](examples/lodge.json)中，两种最低成本的全程同房方案都要调整 Ash，再调整 Elm 或 Cove 之一，成本均为 4 分。若客人同意在第 6 晚前从 2 号房换到 1 号房，原排房无需调整。把 Ash 行末改为 `1` 锁定房间，连续入住最低成本升至 10 分。

用 Node 24 离线运行 `node cli.mjs demo`。在项目目录执行 `python3 -m http.server 3000 --bind 127.0.0.1`，打开 [本机页面](http://127.0.0.1:3000/) 切换简体中文。对比原排房与新排房，点选预订查看限制。刷新或恢复示例会丢弃编辑。上方命令可导出方案、核对报告和复现实验。

- 支持 2–6 间房、1–42 晚、最多 120 笔无冲突原预订。每行填写英文代号、到店、退房、原房号、权重、可用房号。退房日不占房。房号升序，必须包含原房号，单个房号即锁定。网页中用 135 表示 1、3、5 号房。新预订只填到店、退房和可用房号。
- 原客全程同房。每项先最小化调整权重之和，再最小化调整笔数。0 表示新客全程同房，正整数 k 表示从到店日加 k 当晚起换到另一间房。无解为 null。上方两间房的 JSON 只有索引 2 可行。
- 每项给出一个方案和全部并列最优方案数。must 为每个最优方案都调整的行，may 为至少一个最优方案调整的行，行号从 0 开始。CSV 始终导出新排房，代号列请按文本导入。核对命令逐字节重算，独立穷举另见 Python 脚本。
- 576 组合成案例中，完整搜索找出 332 组连续入住方案，仅调整直接冲突预订可得 252 组，其中 17 组成本较高。完整搜索更慢。[技术报告](REPORT.md)含反例、资源限制和复现步骤。

只用于到店前辅助排房。换房不便未计价，须另行确认客人意愿、无障碍条件及清洁时间。未接入酒店系统，未经现场验证。计算在浏览器内完成，下载含代号和日期，请勿输入个人资料。采用 MIT 许可。
