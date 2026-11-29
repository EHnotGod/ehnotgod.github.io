---
title: "RNN 循环神经网络"
publishDate: 2026-11-28
description: "用 nn.RNN 判断一段传感器读数是在上升还是下降。把同一段数据倒放，观察隐藏状态和分类结果怎样改变。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

给你六次连续测量的温度，依次是 18、19、20、21、22、23 度。问题是这段时间温度在上升还是下降。如果把六个数倒过来，均值仍然是 20.5 度，答案却反了。把六次读数先取平均会丢掉做题需要的信息。

循环神经网络（RNN）按顺序读数据，每读一步都会更新一份内部记录，叫**隐藏状态**。我们让 `nn.RNN` 读六次温度，再根据最后的状态判断趋势。下面几段代码放在同一文件里顺序运行，使用 CPU 即可。

## 1. 让一对相反的曲线进入 RNN

`input_size` 是**每次测量有几个数**。这里只有温度，所以填 1。`hidden_size=8` 表示内部记录由 8 个数构成，它决定模型用多少个数描述已经读过的内容。`batch_first=True` 表示把数据排成 `(样本数, 时间步数, 每步特征数)`。[PyTorch 的 RNN 输入与输出](https://docs.pytorch.org/docs/stable/generated/torch.nn.RNN.html)

```python
import torch
from torch import nn

torch.manual_seed(3)
torch.set_num_threads(1)

up = torch.tensor([18., 19., 20., 21., 22., 23.])
temperatures = torch.stack([up, up.flip(0)])
pair = ((temperatures - 20) / 5).unsqueeze(-1)
rnn = nn.RNN(input_size=1, hidden_size=8, batch_first=True)

output, h_n = rnn(pair)
print(pair.shape, output.shape, h_n.shape)
torch.testing.assert_close(output[:, -1], h_n[0])
```

先减 20 再除以 5，把温度变换到零附近，顺序和升降方向都保留。`unsqueeze(-1)` 给每个读数添上特征维。上面的三个形状分别是 `(2, 6, 1)`、`(2, 6, 8)`、`(1, 2, 8)`。

为什么有两份输出？假如想知道读到第三天时模型记下了什么，取 `output[:, 2]`。假如要给整段记录打一个标签，就用读完第六天时的状态 `output[:, -1]`。对于这里单层、单向、等长的输入，它和 `h_n[0]` 相等。`h_n` 的第一维放层和方向，设置 `batch_first=True` 时它依旧在第一维。

![RNN 沿时间展开，同一个循环层接收当天的输入和上一步传来的状态。](./images/rnn-unroll-bptt.png)

图上 $x_1$ 和 $x_2$ 是前两次测量，$h_0$ 是起始状态。PyTorch 默认把起始状态设为零。读到第二次时，网络同时收到第二次测量和包含第一次测量信息的 $h_1$。六次都用同一套权重，所以同一个 `rnn` 也能读取五步或七步的记录。

## 2. 怎样教它区分升温和降温

为避免模型只凭“最后一次温度比较高”猜上升，我们让样本有不同的平均温度。每生成一条上升曲线，就将它反转得到下降曲线。这一对的均值、最大值和最小值完全一样。

```python
def make_pairs(count, seed):
    rng = torch.Generator().manual_seed(seed)
    center = 20 + 3 * torch.randn(count, 1, generator=rng)
    slope = 0.5 + torch.rand(count, 1, generator=rng)
    times = torch.arange(6) - 2.5
    rising = center + slope * times + 0.1 * torch.randn(count, 6, generator=rng)
    curves = torch.cat([rising, rising.flip(1)])
    labels = torch.cat([torch.zeros(count), torch.ones(count)]).long()
    return ((curves - 20) / 5).unsqueeze(-1), labels

train_x, train_y = make_pairs(96, seed=1)
test_x, test_y = make_pairs(48, seed=2)
classifier = nn.Linear(8, 2)

def predict_scores(x):
    states, _ = rnn(x)
    return classifier(states[:, -1])

optimizer = torch.optim.Adam([*rnn.parameters(), *classifier.parameters()], lr=0.02)
criterion = nn.CrossEntropyLoss()
for step in range(100):
    optimizer.zero_grad()
    loss = criterion(predict_scores(train_x), train_y)
    loss.backward()
    optimizer.step()
```

`classifier` 把最后状态中的 8 个数变成 2 个类别分数。第 0 列对应升温，第 1 列对应降温。损失只在序列末尾计算一次，但最后状态是前六步共同算出来的。调用 `backward()` 时，误差信号会沿图中的虚线传回早先的步骤，PyTorch 会合计各步对同一套权重的影响。

## 3. 用反转检验顺序有没有起作用

```python
rnn.eval()
classifier.eval()
with torch.no_grad():
    classes = predict_scores(pair).argmax(dim=1)
    print([["升温", "降温"][i] for i in classes.tolist()])
    correct = predict_scores(test_x).argmax(dim=1) == test_y
    print("测试集答对张数", correct.sum().item(), "/", len(test_y))
```

第一行应当输出 `['升温', '降温']`。两条曲线恰好使用相同的六个数，反转顺序就翻转了它的判断。这道题也可以用首尾相减解决。选择它来练习 RNN，是因为答案容易检查，你能独立判断模型给出的结果是否合理。

换自己的数据时，先确定“一步”对应什么。若一支传感器每小时同时上报温度和湿度，每个样本覆盖 24 小时，输入就应排成 `(样本数, 24, 2)`，`input_size` 改成 2。如果序列长短不同并在末尾补了零，`states[:, -1]` 会取到补齐后的状态，应按每条序列的真实长度取最后一个有效位置。

有些任务里，最后几次测量几乎没有线索，真正重要的事件发生在很早以前。下一篇用设备的报警记录来观察这种情况。[LSTM 长短期记忆网络](/zh/blog/basic-lstm/)
