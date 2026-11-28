---
title: "CNN 卷积神经网络"
publishDate: 2026-11-28
description: "把灰度图当作一张数字表，亲手找出一条竖边，再看卷积网络怎样学会分辨横线和竖线。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

给你两张小图，一张画了横线，一张画了竖线。人看一眼就能分清。计算机拿到的却是两张数字表，每个格子对应一个像素，数越大，那里越亮。如果线向右挪一格，许多格子的数字都变了。我们能写出一条在两个位置都管用的规则吗？

## 拿四个格子找一条边

先只看一个两行两列的小方块。假设 0 是黑色，1 是白色。下面每对方括号都是图里的一行。想一想，哪一块里出现了从亮到暗的竖边？

| 小方块 | 上面一行 | 下面一行 | 左列的和减去右列的和 |
| --- | --- | --- | --- |
| 甲 | `[1, 0]` | `[1, 0]` | $(1+1)-(0+0)=2$ |
| 乙 | `[1, 1]` | `[0, 0]` | $(1+0)-(1+0)=0$ |
| 丙 | `[1, 1]` | `[1, 1]` | $(1+1)-(1+1)=0$ |

甲的左边亮、右边暗，两行都如此，得分是 2。乙也有一条边，但亮暗是上下分开的，两列相减恰好抵消。要找乙这样的横边，把规则换成「上面一行的和减去下面一行的和」就行了。

我们可以把找竖边的规则写成两行数字 `[1, -1]`、`[1, -1]`。盖到图上，逐格相乘再求和，正好相当于左列相加、右列相减。这张记录乘数的小表就叫**卷积核**。如果把甲的黑白对调，得分变成 $-2$。负号也有含义，亮度变化的方向反了。

## 把小方块在整张图上挪一挪

图里的数字可以有许多档亮度。看下图最左边，先用手挡住蓝框以外的数字。框住的上排是 1、2，下排是 5、6。沿用刚才的核，第一格就填 $1-2+5-6=-2$。把框右移一格，同样的四个乘数算出 $2-3+6-7=-2$。

![左侧蓝框圈出四个像素，中间是卷积核，右侧对应位置填入四项乘积之和 −2。](./images/convolution-sliding-window.png)

框挪到不同位置，用的始终是同一张小表，这叫**权重共享**。把每个位置的得分放回对应的位置，得到的得分表叫**特征图**。三行三列的图里，两行两列的框横向能放两次，纵向也能放两次，所以结果有四格。

试着先猜下面两行输出，再用 Python 运行。这个例子只用加减法，把核所做的四次乘法写开了。

```python
image = [
    [0, 1, 0],
    [0, 1, 0],
    [0, 1, 0],
]

for row in range(2):
    scores = []
    for col in range(2):
        left = image[row][col] + image[row + 1][col]
        right = image[row][col + 1] + image[row + 1][col + 1]
        scores.append(left - right)
    print(scores)
```

两行都会输出 `[-2, 2]`。沿着第一行看，先从黑走到白，再从白回到黑，于是一条白线留下了方向相反的两条边。如果把白线改成中间一整行都是 1，这个左右比较的核会在四个位置都给 0。你能换一个方向再把它找出来吗？

## 从找边到认出横线和竖线

一个卷积核回答的是「这里有我在找的东西吗」。要回答「整张图画了什么」，还得把各处的线索合起来。一种做法是同时用找横边和找竖边的核，把各张得分表里的负数改成零（这一步叫 **ReLU**），再分别求平均。刚才那条白色竖线，竖边图变成两行 `[0, 2]`，平均为 1。横边图四格全是 0。这样，整张图就有了两个可以拿来分类的数。

上面是我们用手填的核。训练一个卷积神经网络（CNN）时，我们给它许多已经标好「横」或「竖」的小图。它从随机的核开始，先给「横」和「竖」各算一个分数。对一张标为「横」的图，如果「横」的分数比「竖」的还低，训练程序就根据这次误差调整核和分类层里的数字，让正确答案下次更容易得高分。后面的训练脚本用一批图练习 40 轮，再用另一批图检查它学得怎么样。

接下来可以去读 [RNN 怎样记住先后顺序](/zh/blog/basic-rnn/)。想自己搭图像分类器，再往下查每层的尺寸和实现。

## 选读 · 多张特征图怎样一起计算

把很多张图一次送进去叫一个批次。输入形状 `(N, C_in, H, W)` 依次记录图的张数、每张图的通道数、高、宽。对 RGB 图像，$C_{\mathrm{in}}=3$。普通卷积中，每个输出通道拥有一个跨越所有输入通道的核，三个颜色通道各有一片权重，乘加结果汇总到同一个输出值。$C_{\mathrm{out}}$ 个核会得到 $C_{\mathrm{out}}$ 张特征图。

令 $\widetilde X$ 表示填充后的输入，省略批次下标。输出通道 $o$ 在位置 $(i,j)$ 的值是

$$
Y_{o,i,j}=b_o+\sum_{c,u,v}
W_{o,c,u,v}\,\widetilde X_{c,\,i s_h+u d_h,\,j s_w+v d_w}.
$$

求和遍历输入通道 $c$ 和核的坐标 $(u,v)$，$s$ 是步幅，$d$ 是膨胀率。反传时，同一个核元素在多个窗口里都被使用，所以它的梯度是各位置贡献的和。单个贡献等于上游梯度乘以该窗口对应的输入值。这正是[自动微分与反向传播](/zh/blog/自动微分与反向传播/)里梯度累加的同一个规则。

### 输出尺寸、参数量与感受野

#### 用公式检查形状

单看高度这一维。大小为 $K$、膨胀率为 $D$ 的核，覆盖的实际跨度是 $K_{\mathrm{eff}}=D(K-1)+1$。上下各补 $P$ 格、每次跨 $S$ 格，可放下的完整窗口数为

$$
H_{\mathrm{out}}=
\left\lfloor\frac{H_{\mathrm{in}}+2P-K_{\mathrm{eff}}}{S}\right\rfloor+1.
$$

宽度用相同公式单独计算。以 `Conv2d(3, 16, kernel_size=3, stride=2, padding=1)` 为例，`(8, 3, 32, 32)` 会变成 `(8, 16, 16, 16)`。如果步幅为 1、核为奇数且 $D=1$，每侧填充 $(K-1)/2$ 格可以保持尺寸。

#### 参数有多少

普通卷积的权重形状为 `(C_out, C_in, K_h, K_w)`，每个输出通道还可以有一个偏置。上面的例子参数量为 $16(3\cdot3\cdot3+1)=448$，图像宽高变动也沿用这组权重。

分组卷积把输入和输出通道分成 $g$ 组，各组独立计算。权重形状变为 `(C_out, C_in / groups, K_h, K_w)`，两个通道数都必须能被 $g$ 整除。取 $g=C_{\mathrm{in}}$ 时就是逐通道卷积，常再接一个普通的 $1\times1$ 卷积混合通道。

#### 堆叠后一个输出能看到多大范围

站在原图坐标上，记相邻两个特征点相隔 $j$ 格，单个特征点的理论感受野宽度为 $r$。初始为 $j=r=1$，经过核跨度 $K_{\mathrm{eff}}$、步幅 $S$ 的层后

$$
r_{\mathrm{new}}=r+(K_{\mathrm{eff}}-1)j,\qquad
j_{\mathrm{new}}=jS.
$$

依次通过 `3×3 Conv, stride=1`、`2×2 MaxPool, stride=2`、`3×3 Conv, stride=1`，感受野从 $1$ 变为 $3$、$4$、$8$。padding 会影响边上的有效输入范围，感受野公式描述的是理论跨度。

## 选读 · 用 NumPy 手写卷积前向

下面实现 `groups=1` 的版本，步幅、填充、膨胀率在两个空间维度上共用。循环只走输出位置，`tensordot` 同时完成批次和通道的乘加。和 PyTorch 一样，这里直接把核盖到窗口上，数学上叫互相关。信号处理教材定义的卷积会先翻转核。[PyTorch Conv2d 文档](https://docs.pytorch.org/docs/stable/generated/torch.nn.Conv2d.html)

```python
import numpy as np
import torch
from torch.nn.functional import conv2d


def conv2d_numpy(x, weight, bias, stride=1, padding=0, dilation=1):
    if stride < 1 or padding < 0 or dilation < 1:
        raise ValueError("Invalid stride, padding, or dilation")
    n, channels, height, width = x.shape
    out_channels, kernel_channels, kh, kw = weight.shape
    if channels != kernel_channels or bias.shape != (out_channels,):
        raise ValueError("Input, weight, and bias shapes do not match")

    effective_h = dilation * (kh - 1) + 1
    effective_w = dilation * (kw - 1) + 1
    h_out = (height + 2 * padding - effective_h) // stride + 1
    w_out = (width + 2 * padding - effective_w) // stride + 1
    if h_out < 1 or w_out < 1:
        raise ValueError("Kernel does not fit the padded input")

    x = np.pad(x, ((0, 0), (0, 0), (padding, padding), (padding, padding)))
    result = np.empty(
        (n, out_channels, h_out, w_out), dtype=np.result_type(x, weight, bias)
    )
    for i in range(h_out):
        for j in range(w_out):
            row, col = i * stride, j * stride
            region = x[:, :, row:row + effective_h:dilation, col:col + effective_w:dilation]
            result[:, :, i, j] = (
                np.tensordot(region, weight, axes=((1, 2, 3), (1, 2, 3))) + bias
            )
    return result


image = np.arange(1.0, 17.0).reshape(1, 1, 4, 4)
edge = np.array([[[[1., -1.], [1., -1.]]]])
assert conv2d_numpy(image, edge, np.zeros(1))[0, 0, 0, 0] == -2

rng = np.random.default_rng(4)
x = rng.normal(size=(2, 3, 9, 8))
w = rng.normal(size=(4, 3, 3, 2))
b = rng.normal(size=(4,))
options = dict(stride=2, padding=1, dilation=2)
actual = conv2d_numpy(x, w, b, **options)
expected = conv2d(*(torch.from_numpy(a) for a in (x, w, b)), **options)
np.testing.assert_allclose(actual, expected.numpy())
print(actual.shape)
```

这个版本便于验证索引。实际框架可以重新组织窗口、使用矩阵乘法或选用专门的硬件内核，保持上述张量接口。

## 动手训练 · 让模型自己学会认线

卷积后接 ReLU，让堆叠的层具有非线性。最大池化从每个窗口选出最大的响应并缩小特征图。这个例子关心线的方向，不关心线移动到了哪一行或哪一列，所以在分类前用全局平均池化，把每张特征图压成一个值。最后由全连接层把 16 个描述值映射到两个类别的 logits。

| 层 | 输出形状 |
| --- | --- |
| 输入 | `(N, 1, 12, 12)` |
| Conv + ReLU | `(N, 8, 12, 12)` |
| MaxPool | `(N, 8, 6, 6)` |
| Conv + ReLU | `(N, 16, 6, 6)` |
| AdaptiveAvgPool + Flatten | `(N, 16)` |
| Linear | `(N, 2)` |

下面的脚本会独立生成训练集和测试集，可直接运行，无需下载数据。

```python
import torch
from torch import nn

torch.manual_seed(0)
torch.set_num_threads(1)


def lines(count, seed):
    rng = torch.Generator().manual_seed(seed)
    images = 0.15 * torch.randn(count, 1, 12, 12, generator=rng)
    labels = torch.randint(0, 2, (count,), generator=rng)
    starts = torch.randint(0, 11, (count,), generator=rng)
    for i, (label, start) in enumerate(zip(labels.tolist(), starts.tolist())):
        if label == 0:
            images[i, 0, start:start + 2, :] += 1
        else:
            images[i, 0, :, start:start + 2] += 1
    return images, labels


model = nn.Sequential(
    nn.Conv2d(1, 8, 3, padding=1),
    nn.ReLU(),
    nn.MaxPool2d(2),
    nn.Conv2d(8, 16, 3, padding=1),
    nn.ReLU(),
    nn.AdaptiveAvgPool2d(1),
    nn.Flatten(1),
    nn.Linear(16, 2),
)
x_train, y_train = lines(192, seed=1)
x_test, y_test = lines(96, seed=2)
loss_fn = nn.CrossEntropyLoss()
optimizer = torch.optim.Adam(model.parameters(), lr=0.01)

for _ in range(40):
    optimizer.zero_grad()
    loss = loss_fn(model(x_train), y_train)
    loss.backward()
    optimizer.step()

model.eval()
with torch.no_grad():
    logits = model(x_test)
    assert logits.shape == (96, 2)
    accuracy = (logits.argmax(dim=1) == y_test).float().mean().item()
print(f"test accuracy = {accuracy:.3f}")
```

`CrossEntropyLoss` 接收未归一化的 logits 和整型类别索引，两类任务的目标形状为 `(N,)`。如果换成自己的图片，先检查通道维是否在第二维，标签是否是 `torch.long`，卷积后的高宽是否符合预期。池化和带步幅的卷积都会丢掉空间细节，做定位或分割时要保留更高分辨率的特征。

## 参考资料与下一篇

- LeCun 等人的文档识别论文展示了卷积网络如何在字符识别任务中组织卷积、下采样与分类。[Gradient-Based Learning Applied to Document Recognition](https://doi.org/10.1109/5.726791)
- 官方文档给出了分组卷积、膨胀率与输出尺寸的精确定义。[PyTorch Conv2d](https://docs.pytorch.org/docs/stable/generated/torch.nn.Conv2d.html)

下一篇看[RNN 循环神经网络](/zh/blog/basic-rnn/)，把计算从二维空间移到有先后顺序的序列上。
