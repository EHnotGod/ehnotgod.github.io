---
title: "LSTM 长短期记忆网络"
publishDate: 2026-11-28
description: "先看红灯，等几拍，再报颜色。用一个记颜色的小游戏，亲手算出 LSTM 的记忆怎样写入、保留和读出。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

玩个小游戏。第一拍亮红灯或蓝灯，接下来屏幕只闪灰点，最后才问你「第一拍是什么颜色」。假设红记作 +1，蓝记作 −1。看到红灯时，你会在纸上记下 +1。灰点闪过时，把纸上的 +1 留着。最后被问到时，再读出这个数。

[上一篇的简单 RNN](/zh/blog/basic-rnn/) 每过一拍都会重新计算整份状态。长短期记忆网络（LSTM）多传一份可以单独保留的记录，叫**细胞状态**，通常写成 $c$。拿记颜色这件事来推一遍，就能看明白它为什么还要有三道「门」。

## 看见灰点时，怎样让纸上的数保持原样？

假设纸上是 +1，眼前突然闪过一个灰点。更新记录要做两个决定。旧内容留几成？眼前的候选内容写几成？给这两个比例各取一个 0 到 1 之间的数，就能写出更新规则。

$$
\text{新记忆}=\text{保留比例}\times\text{旧记忆}+\text{写入比例}\times\text{候选内容}
$$

第一个比例叫**遗忘门**。这个名字容易读反，门值为 1 时，旧记忆乘以 1，整份留下。第二个比例叫**输入门**。即使灰点产生了候选内容，只要写入比例为 0，这一项对纸上的数就没有影响。这两个比例各自独立，可以同时很小，也可以同时很大。

| 这一拍看到什么 | 原来的数 | 留几成 | 写几成 | 候选内容 | 算完纸上是多少 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 红灯 | 0 | 0 | 1 | +1 | $0\times0+1\times1=1$ |
| 灰点 | 1 | 1 | 0 | −0.3 | $1\times1+0\times(-0.3)=1$ |
| 再来一个灰点 | 1 | 1 | 0 | +0.2 | $1\times1+0\times0.2=1$ |

假如第二拍代表「改记蓝灯」，旧的 +1 就得擦掉。用第一行的两个比例，再把候选内容换成 −1，新记忆就是 −1。同一条规则，换一下门值，就能选择保留或改写。

## 为什么还要有一道输出门？

在这个游戏里，记住红色和报出红色发生在不同的时刻。LSTM 让纸上的数继续向后传，同时另外算一份当前可供后续计算使用的数，叫**隐藏状态** $h$。它先用 `tanh` 把记忆压在 −1 到 1 之间，再乘第三个比例，也就是**输出门**。

跟着运行下面三步。`candidate` 是本拍准备写入的值，`keep`、`write`、`read` 是三道门。为了让你能逐行核算，这里手动指定门值，用 0 和 1 演示接近全关和全开的情形。

```python
from math import tanh

memory = 0.0
steps = [
    # 候选值，留多少，写多少，读多少
    (1.0, 0, 1, 0),    # 看到红灯
    (-0.3, 1, 0, 0),   # 灰点闪过
    (0.2, 1, 0, 1),    # 问第一拍的颜色
]
for candidate, keep, write, read in steps:
    memory = keep * memory + write * candidate
    hidden = read * tanh(memory)
    print(round(memory, 3), round(hidden, 3))
```

前两行都是 `1.0 0.0`。第三行是 `1.0 0.762`。现在把第一拍的 `1.0` 换成 `-1.0` 再跑一次，最后读出的数也会变成负数。这个小游戏可以直接用正负判断颜色。真正的分类程序会把隐藏状态交给一层负责给各类别打分的网络。

![LSTM 的上方路径将保留下来的旧记忆与新写入的内容相加，右侧分支通过输出门读出隐藏状态。](./images/lstm-gate-flow.png)

读图时从左边的 $c_{t-1}$ 走到右边的 $c_t$。第一个乘号对应代码里的 `keep * memory`，加号处汇入 `write * candidate`。再用手指沿右边向下走，才是计算 `hidden` 的一步。图上写的 $f,i,g,o$ 依次对应 `keep, write, candidate, read`。

## 谁来决定哪一拍开门？

练习里是我们告诉程序「现在要记」「现在要读」。训练真正的模型时，可以只给它一串输入和最后的正确颜色。模型每一步都看当前输入和上一步的隐藏状态，给每道门算一个分数，再用一个叫 sigmoid 的函数把分数换成 0 到 1 之间的比例。猜错颜色带来的误差会用于调整算分的权重。于是红灯和灰点可以产生不同的门值。模型学出的具体数值也可能和手填的表不同。

后面的训练实验把灯的颜色换成第一项的正负号，中间夹 15 项噪声，最后才让网络作答。想先了解另一种寻找早期信息的办法，可以接着读 [Transformer 怎样回看前文](/zh/blog/basic-transformer/)。

## 选读 · 把三道门写成矩阵

输入 $x_t$ 的维度为 $D$，上一步的 $h_{t-1}$ 与 $c_{t-1}$ 的维度都为 $H$。先对输入和旧隐藏状态做两次线性变换，得到一份长为 $4H$ 的向量，切成四段

$$
[z_i,z_f,z_g,z_o]=x_tW_x+h_{t-1}W_h+b.
$$

这四段分别负责输入门、遗忘门、候选内容和输出门。门用 sigmoid 转到 $[0,1]$，候选内容用 $\tanh$ 转到 $[-1,1]$。完整更新是

$$
\begin{aligned}
i_t &= \sigma(z_i), & f_t &= \sigma(z_f),\\
g_t &= \tanh(z_g), & o_t &= \sigma(z_o),\\
c_t &= f_t\odot c_{t-1}+i_t\odot g_t,\\
h_t &= o_t\odot\tanh(c_t).
\end{aligned}
$$

| 向量 | 参与的计算 | 接近 0 时会怎样 |
| --- | --- | --- |
| 遗忘门 $f_t$ | 从旧细胞状态保留多少 | 旧记忆在该维几乎被清空 |
| 输入门 $i_t$ | 写入多少候选内容 | 候选内容在该维几乎写不进去 |
| 候选 $g_t$ | 提供有正有负的新内容 | 该维写入的内容很少 |
| 输出门 $o_t$ | 从细胞状态暴露多少到 $h_t$ | 该维的隐藏输出很小，细胞状态可以继续保留 |

例如某个维度上，原来的 $c_{t-1}=0.8$，遗忘门为 $0.9$，输入门为 $0.2$，候选值为 $-0.5$。新记忆为 $0.9\times0.8+0.2\times(-0.5)=0.62$。若输出门是 $0.4$，对应的隐藏状态为 $0.4\tanh(0.62)\approx0.220$。隐藏状态读出来的数值可以比内部记忆小得多。

## 选读 · 梯度为什么能走得更远

把门值和经过 $h$ 的支路单独看，细胞状态的直接传递项是 $f_t\odot c_{t-1}$。沿着这条直接边，$c_t$ 对 $c_{t-1}$ 的局部导数是

$$
\left.\frac{\partial c_t}{\partial c_{t-1}}\right|_{\text{直接路径}}
=\operatorname{diag}(f_t).
$$

连续 $k$ 步沿这条路径传递时，对应维度的梯度会乘上这 $k$ 个遗忘门值。门在需要记住的阶段能学到接近 1，梯度就能在这些阶段保留得更多。门持续偏小，或者梯度走进其他饱和的分支时，梯度依然可能变小。

完整反传还要算其他路径。比如时刻 $t$ 的隐藏状态读出了 $c_t$，自己的损失和未来门控传回来的 $h_t$ 梯度都会贡献到 $c_t$。设已有上游梯度 $\bar h_t$ 和来自未来的 $\bar c_t^{\mathrm{future}}$，先合并

$$
\bar c_t=\bar c_t^{\mathrm{future}}
+\bar h_t\odot o_t\odot\bigl(1-\tanh^2(c_t)\bigr).
$$

然后，$\bar c_t\odot f_t$ 传回旧细胞状态，$\bar c_t\odot c_{t-1}$ 传给遗忘门。输入门、候选内容和输出门也各自用乘积法则和激活函数导数往回传。用自动微分库时，这些分支会合并到同一棵计算图里。

## 选读 · 合并矩阵与参数量

单向、单层、无投影时，PyTorch 的 `weight_ih_l0` 是 `(4H, D)`，`weight_hh_l0` 是 `(4H, H)`，顺序为 `i, f, g, o`。框架按 `x @ weight.T` 做乘法，所以存储形状与前文使用的 $W_x$、$W_h$ 互为转置。

PyTorch 还为这两组线性变换各存了一份偏置，前向会把它们相加。参数量因此为 $4HD+4H^2+8H$。例如 $D=3$、$H=5$ 时总量为 $200$。若自己只存一份合并偏置，等式中的最后一项就变成 $4H$。[PyTorch LSTM 参数布局](https://docs.pytorch.org/docs/stable/generated/torch.nn.LSTM.html)

### 用 NumPy 重算一个 LSTMCell

本例直接取 PyTorch 初始化的权重，在 NumPy 中重算同一组批次的两个状态。这样可以同时验证矩阵转置、切片顺序和偏置相加。

```python
import numpy as np
import torch
from torch import nn


def sigmoid(x):
    return np.exp(-np.logaddexp(0, -x))


def lstm_step(x, h, c, wx, wh, bias):
    gates = x @ wx + h @ wh + bias
    zi, zf, zg, zo = np.split(gates, 4, axis=-1)
    i = sigmoid(zi)
    f = sigmoid(zf)
    g = np.tanh(zg)
    o = sigmoid(zo)
    c_next = f * c + i * g
    h_next = o * np.tanh(c_next)
    return h_next, c_next


torch.manual_seed(2)
cell = nn.LSTMCell(3, 5).double()
x = torch.randn(2, 3, dtype=torch.float64)
h = torch.randn(2, 5, dtype=torch.float64)
c = torch.randn(2, 5, dtype=torch.float64)

with torch.no_grad():
    expected_h, expected_c = cell(x, (h, c))
    bias = (cell.bias_ih + cell.bias_hh).numpy()
    actual_h, actual_c = lstm_step(
        x.numpy(), h.numpy(), c.numpy(),
        cell.weight_ih.numpy().T, cell.weight_hh.numpy().T, bias,
    )

np.testing.assert_allclose(actual_h, expected_h.numpy())
np.testing.assert_allclose(actual_c, expected_c.numpy())
assert sum(p.numel() for p in cell.parameters()) == 200
print(actual_h.shape, actual_c.shape)
```

## 动手训练 · 隔 15 拍读出第一拍的符号

这里用长度为 16 的单变量序列。第一步写入 $+1$ 或 $-1$，其余位置只有少量独立噪声，标签由第一步的符号决定。模型直到最后一个时间步才输出类别。测试集用另一个随机种子生成，评估的是同样长度和规则下的记忆能力。

```python
import torch
from torch import nn

torch.manual_seed(0)
torch.set_num_threads(1)


def memory_batch(count, steps, seed):
    rng = torch.Generator().manual_seed(seed)
    labels = torch.randint(0, 2, (count,), generator=rng)
    x = 0.05 * torch.randn(count, steps, 1, generator=rng)
    x[:, 0, 0] = 2 * labels.float() - 1
    return x, labels


lstm = nn.LSTM(input_size=1, hidden_size=12, batch_first=True)
readout = nn.Linear(12, 2)
x_train, y_train = memory_batch(128, steps=16, seed=1)
x_test, y_test = memory_batch(96, steps=16, seed=2)

# The combined forget bias starts at 1.
with torch.no_grad():
    hidden = lstm.hidden_size
    lstm.bias_ih_l0[hidden:2 * hidden].fill_(1)
    lstm.bias_hh_l0[hidden:2 * hidden].zero_()


def classify(x):
    output, (h_n, c_n) = lstm(x)
    assert output.shape[:2] == x.shape[:2]
    assert h_n.shape == c_n.shape == (1, x.size(0), 12)
    return readout(h_n[-1])


optimizer = torch.optim.Adam([*lstm.parameters(), *readout.parameters()], lr=0.02)
loss_fn = nn.CrossEntropyLoss()
for _ in range(80):
    optimizer.zero_grad()
    loss = loss_fn(classify(x_train), y_train)
    loss.backward()
    optimizer.step()

lstm.eval()
readout.eval()
with torch.no_grad():
    test_accuracy = (classify(x_test).argmax(dim=-1) == y_test).float().mean()
print(f"test accuracy = {test_accuracy.item():.3f}")
```

`output` 是最后一层所有时间步的隐藏状态，`h_n` 与 `c_n` 是各层及方向在序列结束时的状态。即使 `batch_first=True`，最终状态的批次维仍在第二维。用单层单向等长批次时，`output[:, -1]` 与 `h_n[-1]` 相同。若数据经过 padding，应像[RNN 的变长示例](/zh/blog/basic-rnn/)一样传真实长度或正确取有效位置。

### LSTM 与 GRU

LSTM 把 $h_t$ 与 $c_t$ 分开，用三道门控制读写。GRU 只传一份隐藏状态，通过更新门混合旧状态与新候选，并用重置门控制旧状态怎样参与候选计算。相同输入和隐藏维度下，GRU 通常有较少的门控参数，实际速度和效果还要看任务、序列长度及实现。[PyTorch GRU](https://docs.pytorch.org/docs/stable/generated/torch.nn.GRU.html)

## 参考资料与下一篇

- 最初的 LSTM 论文从长期梯度问题出发，引入了更稳定的误差信号路径。[Hochreiter 与 Schmidhuber，Long Short-Term Memory](https://doi.org/10.1162/neco.1997.9.8.1735)
- 现代实现的门、状态、参数及双向接口以官方文档为准。[PyTorch LSTM](https://docs.pytorch.org/docs/stable/generated/torch.nn.LSTM.html)

下一篇看[Transformer](/zh/blog/basic-transformer/)，用自注意力直接混合多个位置的信息。
