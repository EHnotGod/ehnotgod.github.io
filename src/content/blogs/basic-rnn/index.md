---
title: "RNN 循环神经网络"
publishDate: 2026-11-28
description: "同样的两场雨，先下和后下会留下什么区别？用几行 Python 跟着 RNN 读三天的记录，看懂隐藏状态和时间展开图。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

周一下一场雨，周二放晴。另一周恰好反过来，周一晴，周二下雨。两周的雨量合计一样。要问「周二晚上泥地还湿不湿」，你大概更想知道**最近**下过雨没有。怎样让一个程序也分得出这两个顺序？

## 只留一个数，过一天更新一次

我们先自己定个简化的规则。下雨记为 1，晴天记为 0。假设每天到傍晚，昨天留下的湿度只剩一半，再加上今天的雨。拿一张纸，先写 0 表示开始时地面是干的，然后每天擦掉旧数，填上新数。

| 天 | 今天的雨 | 昨天留下的湿度 | 今天傍晚的计算 |
| --- | --- | --- | --- |
| 周一 | 1 | 0 | $0.5\times0+1=1$ |
| 周二 | 0 | 1 | $0.5\times1+0=0.5$ |
| 周三 | 0 | 0.5 | $0.5\times0.5+0=0.25$ |

如果把那场雨挪到周二，三天的记录就依次是 0、1、0.5。周三晚上手里只有一个数，它仍然带着前几天的影响。**循环神经网络（RNN）**也是这样读序列的。每读一项，就把刚读到的数和上一步留下的记录一起算一遍。在网络里，这份随输入更新的记录叫**隐藏状态**。这里的「隐藏」指它是模型的内部记录，我们运行程序时可以把它打印出来。

## 把纸上的计算交给 Python

下面把记录叫作 `state`。常见的简单 RNN 还会把加好的数送进 `tanh`，它把结果压在 −1 和 1 之间。比如输入 0 得到 0，输入 1 大约得到 0.762。先观察这一行代码怎样把昨天接到今天，数值和刚才的简化规则会有一点区别。

```python
from math import tanh

def read_weather(days):
    state = 0.0
    for rain in days:
        state = tanh(rain + 0.5 * state)
        print(f"{state:.3f}")

read_weather([1, 0, 0])
```

输出依次是 `0.762`、`0.363`、`0.180`。试试 `[0, 1, 0]`。两次都以晴天收尾，最后的记录却分别约为 0.180 和 0.363。再把 `0.5` 改成 `0`，最后的结果就相同了。因为昨天的状态乘了零，今天只能看到今天的输入。

## 读展开图时，先用手指走一遍

![RNN 展开三步，输入进入对应的状态，状态向右交给下一天，虚线箭头从误差向左返回。](./images/rnn-unroll-bptt.png)

先看向右的实线。$x_1,x_2,x_3$ 是依次读到的三天雨量，$h_0$ 是那张刚写上 0 的纸，$h_1,h_2,h_3$ 就是程序打印的三个数。图上画了三个计算位置，对应同一个 `for` 循环跑了三遍，那个 0.5 始终只有一份。

我们手填了 0.5。一旦有了大量天气记录和实际测得的泥地湿度，就可以让网络自己学这个系数。比如让它只在周三晚上报一个预测值，和周三的实测值比较。要调系数，得算出它在周一、周二、周三分别怎样影响最后的误差，再合起来。沿状态链往回追，就是图里的反向箭头，也是后文「沿时间反向传播」的来历。

试想周一之后连晴十天。纸上那个数会一天天缩小。如果任务换成「十天后还要准确报告第一天有没有下雨」，按天打折就很吃亏了。[下一篇 LSTM](/zh/blog/basic-lstm/) 从一个需要把早先信息原样保留下来的任务讲起。

## 选读 · 把一个数扩成一排数

代码里的 `rain` 是 $x_t$，循环开头的 `state` 是 $h_{t-1}$。如果还想同时记录气温和风速，可以把当天的输入写成一排数。每项输入对每项新状态都可以有自己的乘数，把乘数排成表就是权重矩阵。

一个样本在时刻 $t$ 的输入 $x_t$ 是长度为 $D$ 的行向量，隐藏状态 $h_t$ 是长度为 $H$ 的行向量。由初始状态 $h_0$ 开始，依次计算

$$
a_t=x_tW_x+h_{t-1}W_h+b,\qquad
h_t=\tanh(a_t).
$$

$W_x$ 的形状为 $(D,H)$，$W_h$ 为 $(H,H)$，$b$ 为 $(H,)$。长度为 $T$ 的序列共做 $T$ 次递推，重复使用同一组参数。若打包 $N$ 条等长序列，$x_t$ 与 $h_t$ 就分别是 $(N,D)$ 和 $(N,H)$ 的矩阵。

取标量情形 $h_0=0$、$W_x=1$、$W_h=0.5$、$b=0$。读入 $[1,0]$，$h_1=\tanh(1)\approx0.762$，$h_2=\tanh(0.5h_1)\approx0.363$。输入若变成 $[0,1]$，最终状态约为 $0.762$。单步公式相同，状态经过的路径变了。

### 从状态得到任务输出

- **整段分类**可以将最后一个有效状态 $h_T$ 接线性层，得到类别 logits。
- **逐步标注**可以将每个 $h_t$ 接同一个线性层，输出长度为 $T$ 的标签序列。
- **预测下一项**可以让 $h_t$ 输出第 $t+1$ 项的分布，训练时让输入和标签错开一格。

双向 RNN 加一条从末尾往前读的分支，可以给每个位置同时提供前后文。因果预测只能使用当前及之前的输入，应使用单向网络。

## 选读 · 沿时间反向传播（BPTT）

把 RNN 展成一个链式计算图，$h_t$ 会同时影响当前的任务输出和后续的 $h_{t+1}$。设 $g_t$ 是时刻 $t$ 的损失对 $h_t$ 的直接梯度，$\delta_t=\partial L/\partial a_t$。按照行向量记法，从最后一项向前递推

$$
\begin{aligned}
\delta_t
&=\bigl(g_t+\delta_{t+1}W_h^{\mathsf T}\bigr)\odot(1-h_t^2),\\
\frac{\partial L}{\partial W_x}
&=\sum_{t=1}^{T}x_t^{\mathsf T}\delta_t,\\
\frac{\partial L}{\partial W_h}
&=\sum_{t=1}^{T}h_{t-1}^{\mathsf T}\delta_t,\qquad
\frac{\partial L}{\partial b}=\sum_{t=1}^{T}\delta_t.
\end{aligned}
$$

最后一项之后的 $\delta_{T+1}$ 为零。若只在句末做分类，$g_1$ 到 $g_{T-1}$ 为零，较早的状态仍会经由递推得到梯度。参数被每一个时间步使用，所以求导时必须把所有时间步的贡献相加。

### 为什么长依赖难学

标量情形的每一步会把从未来传回的梯度乘上 $W_h(1-h_t^2)$。如果连续 30 步的乘子都是 0.8，经过这条路径后梯度只剩 $0.8^{30}\approx0.00124$。向量情形则是反复乘局部雅可比矩阵，梯度可能沿某些方向变小、沿另一些方向变大。$\tanh$ 进入饱和区时，其导数也会变小。

梯度裁剪会限制单次更新前的梯度范数，主要应对梯度爆炸。截断 BPTT 会在片段交界处断开旧计算图，前向状态仍继续传递，梯度只在当前窗口内传播。需要跨批延续状态时，应确认这些批次真的是同一条序列的连续片段。[Pascanu 等人对梯度消失和爆炸的分析](https://proceedings.mlr.press/v28/pascanu13.html)

## 动手验证 · 用 NumPy 对照梯度

下面先用一条序列对全部时刻计算平均平方损失，再对 $W_h$ 做中心有限差分。改动一个共享权重后重跑整个前向，数值梯度会包含这个权重在所有时刻的影响。

```python
import numpy as np


def rnn_forward(xs, wx, wh, bias):
    states = np.zeros((len(xs) + 1, len(bias)), dtype=xs.dtype)
    for t, x in enumerate(xs):
        states[t + 1] = np.tanh(x @ wx + states[t] @ wh + bias)
    return states


def loss_and_grads(xs, target, wx, wh, bias):
    states = rnn_forward(xs, wx, wh, bias)
    diff = states[1:] - target
    loss = 0.5 * np.sum(diff ** 2) / len(xs)

    dwx, dwh, db = np.zeros_like(wx), np.zeros_like(wh), np.zeros_like(bias)
    dh_next = np.zeros_like(bias)
    for t in reversed(range(len(xs))):
        h_prev, h = states[t], states[t + 1]
        dh = diff[t] / len(xs) + dh_next
        dz = dh * (1 - h ** 2)
        dwx += np.outer(xs[t], dz)
        dwh += np.outer(h_prev, dz)
        db += dz
        dh_next = dz @ wh.T
    return loss, (dwx, dwh, db)


rng = np.random.default_rng(0)
xs = rng.normal(size=(5, 3))
target = rng.normal(size=(5, 2))
wx = rng.normal(scale=0.2, size=(3, 2))
wh = rng.normal(scale=0.2, size=(2, 2))
bias = np.zeros(2)
loss, (_, dwh, _) = loss_and_grads(xs, target, wx, wh, bias)

eps = 1e-5
numerical = np.empty_like(wh)
for index in np.ndindex(wh.shape):
    delta = np.zeros_like(wh)
    delta[index] = eps
    plus, _ = loss_and_grads(xs, target, wx, wh + delta, bias)
    minus, _ = loss_and_grads(xs, target, wx, wh - delta, bias)
    numerical[index] = (plus - minus) / (2 * eps)
np.testing.assert_allclose(dwh, numerical, rtol=1e-6, atol=1e-8)
print(f"loss = {loss:.4f}, max gradient error = {abs(dwh - numerical).max():.2e}")
```

## 动手应用 · 让 PyTorch 一次读多条长短不同的序列

给 `nn.RNN` 设置 `batch_first=True`，输入与输出的头两维分别是批次和时间。最后的隐藏状态依然将层数与方向放在第一维。[PyTorch RNN 文档](https://docs.pytorch.org/docs/stable/generated/torch.nn.RNN.html)

| 张量 | 单层单向的形状 | 含义 |
| --- | --- | --- |
| `x` | `(N, T, D)` | 每个时间步的输入 |
| `output` | `(N, T, H)` | 最后一层各时刻的状态 |
| `h_n` | `(1, N, H)` | 每条序列的最终隐藏状态 |

把不同长度的样本补零后直接送入 RNN，短序列在补齐的位置依然会更新状态。可以用 `pack_padded_sequence` 提供真实长度，再从 `h_n[-1]` 取每个样本的最后有效状态。下面先用打包批次算一次，再把每条序列单独送进同一个网络验证。

```python
import torch
from torch import nn
from torch.nn.utils.rnn import pack_padded_sequence

torch.manual_seed(1)

lengths = torch.tensor([5, 2, 4])
x = torch.randn(3, 5, 3)
for i, length in enumerate(lengths.tolist()):
    x[i, length:] = 0

rnn = nn.RNN(input_size=3, hidden_size=4, batch_first=True)
classifier = nn.Linear(4, 2)
packed = pack_padded_sequence(x, lengths, batch_first=True, enforce_sorted=False)
_, h_n = rnn(packed)
logits = classifier(h_n[-1])
assert logits.shape == (3, 2)

for i, length in enumerate(lengths.tolist()):
    _, separate_state = rnn(x[i:i + 1, :length])
    torch.testing.assert_close(h_n[:, i:i + 1], separate_state)
print(logits.shape)
```

多层结构会把下层每个时刻的输出送给上层。双向时 `output` 的最后一维会拼接两个方向，`h_n` 的第一维则是 `num_layers * num_directions`。用双向模型做整句分类时，可以显式把最后一层两个方向的最终状态拼接起来。

## 参考资料与下一篇

- 官方文档列出了循环层、批次维和隐藏状态的接口。[PyTorch RNN](https://docs.pytorch.org/docs/stable/generated/torch.nn.RNN.html)
- 关于梯度范数、裁剪和长期依赖的分析见原论文。[On the difficulty of training recurrent neural networks](https://proceedings.mlr.press/v28/pascanu13.html)

下一篇是[LSTM 长短期记忆网络](/zh/blog/basic-lstm/)。它保留了时间递推，并给记忆和梯度增加一条更直接的路径。
