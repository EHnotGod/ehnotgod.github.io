---
title: "LSTM 长短期记忆网络"
publishDate: 2026-11-28
description: "用 nn.LSTM 从设备日志判断报警是否解除。对照两段结尾相同的记录，理解细胞状态、隐藏状态以及分类时该取哪一个。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

设备每分钟发一条消息。`报警` 表示设备进入报警状态，`解除` 表示恢复，`心跳` 只表示设备仍在通信。现在给你一段日志，请判断最后一分钟设备是否还在报警。

| 从左到右读日志 | 最后的状态 |
| --- | --- |
| 报警 → 心跳 → 心跳 → 心跳 | 报警中 |
| 报警 → 解除 → 心跳 → 心跳 | 已恢复 |
| 解除 → 报警 → 心跳 → 心跳 | 报警中 |

第二、三行的消息种类、数量和最后两项完全相同。要区分它们，就得记得最近一次改变状态的事件，并在其后的心跳期间保留这个信息。本篇用 `nn.LSTM` 来学这个规律。所有代码在同一个装好 PyTorch 的 Python 环境里依次执行。

## 1. LSTM 怎样让早先的消息影响结论

普通 RNN 每读一条消息都会重新计算隐藏状态。心跳连续出现许多次，早先的报警对最后状态的影响就可能变弱。长短期记忆网络（LSTM）在隐藏状态 $h$ 之外，额外传递一份**细胞状态** $c$。每步更新时，它分别计算旧内容保留多少、新内容写入多少，以及更新后读出多少。

![上方横线传递细胞状态，左侧乘号调节保留量，中间加号接收新内容，右边分支产生隐藏状态。](./images/lstm-gate-flow.png)

顺着图最上面的线读。遇到心跳时，理想的做法是让“是否报警”这部分旧内容大多保留，同时少写新内容。遇到解除消息时，则需要把旧报警信息换成新状态。控制保留和写入比例的分别叫**遗忘门**和**输入门**。图右边的**输出门**决定内部记忆有多少反映到这一步的隐藏状态。每道门都能随着输入和上一时刻的隐藏状态变化。训练时只告诉模型最后是否报警，门的具体取值由模型学习。

## 2. 把消息编码后交给 nn.LSTM

用两个位置表示一条消息。报警记作 `[1, 0]`，解除记作 `[0, 1]`，心跳记作 `[0, 0]`。这样 `input_size=2`。这里每条消息都真的占一分钟，即使两个数字全是零，它也算一个有效时间步。

```python
import torch
from torch import nn

torch.manual_seed(4)
torch.set_num_threads(1)
events = torch.tensor([[0., 0.], [1., 0.], [0., 1.]])  # 心跳、报警、解除
examples = torch.tensor([
    [1, 2, 0, 0, 0, 0, 0, 0],
    [2, 1, 0, 0, 0, 0, 0, 0],
])
lstm = nn.LSTM(input_size=2, hidden_size=12, batch_first=True)
head = nn.Linear(12, 2)

output, (h_n, c_n) = lstm(events[examples])
print(output.shape, h_n.shape, c_n.shape)
torch.testing.assert_close(output[:, -1], h_n[0])
```

`events[examples]` 用每条消息的编号取出对应的两项编码，输入形状是 `(2, 8, 2)`。`output` 收集每一步的隐藏状态，形状为 `(2, 8, 12)`。`h_n` 和 `c_n` 分别保存最后的隐藏状态和细胞状态，形状都是 `(1, 2, 12)`。这里的 1 表示只有一个方向、一层网络。

分类时取 `h_n[0]` 送给 `head`，每台设备就会得到两个类别分数。还有一种常见需求是日志分批抵达。此时可把第一段返回的 `(h_n, c_n)` 原样作为同一批设备下一段日志的初始状态，两份状态都要传。[PyTorch 的 LSTM 状态接口](https://docs.pytorch.org/docs/stable/generated/torch.nn.LSTM.html)

## 3. 只用日志末尾的标签训练

每条训练记录有 16 拍，包含一到两条状态事件，其余位置都是心跳。第一次事件出现在哪一拍、是否出现第二次事件、事件类型，都在生成时决定。标签取最后一次事件的类型。模型必须从消息序列本身找出答案。

```python
def make_logs(count, seed):
    rng = torch.Generator().manual_seed(seed)
    ids = torch.zeros(count, 16, dtype=torch.long)
    rows = torch.arange(count)
    first_time = torch.randint(4, (count,), generator=rng)
    first_event = torch.randint(1, 3, (count,), generator=rng)
    ids[rows, first_time] = first_event

    has_second = torch.rand(count, generator=rng) < 0.65
    second_time = torch.randint(4, 12, (count,), generator=rng)
    second_event = torch.randint(1, 3, (count,), generator=rng)
    ids[rows[has_second], second_time[has_second]] = second_event[has_second]
    latest = torch.where(has_second, second_event, first_event)
    return events[ids], (latest == 1).long()  # 类别 1 表示报警中

def classify(logs):
    _, (last_hidden, _) = lstm(logs)
    return head(last_hidden[0])

train_x, train_y = make_logs(256, seed=1)
test_x, test_y = make_logs(128, seed=2)
optimizer = torch.optim.Adam([*lstm.parameters(), *head.parameters()], lr=0.02)
criterion = nn.CrossEntropyLoss()
for step in range(160):
    optimizer.zero_grad()
    loss = criterion(classify(train_x), train_y)
    loss.backward()
    optimizer.step()
```

最后一条输入在训练集中总是心跳，两类设备都可能发出它。若把 `classify` 的输入截成最后一拍，分类器对所有样本都会收到相同的输入。保留完整序列，先前的事件才有机会影响结论。

## 4. 检查同一段日志能否分两次读

```python
lstm.eval()
head.eval()
with torch.no_grad():
    logs = events[examples]
    classes = classify(logs).argmax(dim=1).tolist()
    print([["已恢复", "报警中"][i] for i in classes])
    print("测试准确率", (classify(test_x).argmax(1) == test_y).float().mean().item())

    _, saved_state = lstm(logs[:, :2])
    _, (last_hidden, _) = lstm(logs[:, 2:], saved_state)
    torch.testing.assert_close(head(last_hidden[0]), classify(logs))
```

这两条日志的结尾都是六次心跳，第一条应输出「已恢复」，第二条应输出「报警中」。最后三行又做了一次不同的检验。先读两条事件，存下状态，再接着读六次心跳，最终分数应和一次读完相同。以后接入一台新设备，要为它重新开始一份状态。

至此，早先的消息一直靠状态逐步向后传。下一篇换一种访问记录的方式，让查询位置直接从前面的记录里选取信息。[Transformer 与自注意力](/zh/blog/basic-transformer/)
