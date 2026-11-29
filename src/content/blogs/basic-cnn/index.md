---
title: "CNN 卷积神经网络"
publishDate: 2026-11-28
description: "用 nn.Conv2d 识别有噪声的小图。跟踪图像从像素到类别分数的形状变化，再测试一条移到新位置的线。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

一张黑底小图里有一条白线。任务是判断线是横的还是竖的。难点在于，每张图里线的位置都可能不同。如果只记住“第六行很亮”，下一张图把横线画到第三行，规则就失效了。

卷积神经网络（CNN）可以在图的各处寻找相同的局部特征。我们用 PyTorch 训练一个小分类器，最后给它两张只差一次转置的图，看它会不会跟着改变判断。各段代码在同一个 Python 文件里从上到下运行，只需安装 `torch`，数据由程序生成。

## 1. 一张图和一个标签长什么样

灰度图中，每个像素只有一个亮度值，可以用一张数字表保存。在 PyTorch 里，把多张图一起送入卷积层时约定写成 `(张数, 通道数, 高, 宽)`。因此 `(96, 1, 12, 12)` 表示 96 张 12 像素见方的灰度图。彩色 RGB 图片在相同位置通常有红、绿、蓝三个值，通道数就是 3。

```python
import torch
from torch import nn

torch.manual_seed(7)
torch.set_num_threads(1)

def make_lines(count, seed):
    rng = torch.Generator().manual_seed(seed)
    images = 0.12 * torch.randn(count, 1, 12, 12, generator=rng)
    labels = torch.randint(2, (count,), generator=rng)
    positions = torch.randint(1, 11, (count,), generator=rng)
    for image, label, position in zip(images, labels.tolist(), positions.tolist()):
        if label == 0:
            image[0, position, :] += 1     # 固定行，整行变亮
        else:
            image[0, :, position] += 1     # 固定列，整列变亮
    return images, labels

train_x, train_y = make_lines(192, seed=1)
test_x, test_y = make_lines(96, seed=2)
print(train_x.shape, train_y.shape)
```

输出是 `torch.Size([192, 1, 12, 12])` 和 `torch.Size([192])`。每张图对应一个整数标签，0 表示横线，1 表示竖线。训练集与测试集的背景噪声分别生成，这样能检查模型遇到另一批图片时的表现。

## 2. 一层卷积在图上找什么

看图中左上角的四个像素。假设让一个小窗口计算“左边两个亮度之和减去右边两个亮度之和”，这里会得到 $1+5-2-6=-2$。窗口向右移动，计算规则保持相同。左右亮度变化大时，这个规则给出的数绝对值大，均匀区域则接近零。把各位置的结果按原位置排起来，就得到一张**特征图**。

![卷积核在不同位置复用同一组权重，左上角窗口得到 −2。](./images/convolution-sliding-window.png)

图里选了一个容易读懂的核。实际调用 `nn.Conv2d(1, 8, kernel_size=3, padding=1)`，会创建 8 个可训练的核，每个核同时看周围 $3\times3$ 个像素。核里的数字由训练决定。`padding=1` 会在四周各补一圈零，配合这里的步幅 1，卷积后图的宽高仍是 12。[PyTorch 的 Conv2d 参数说明](https://docs.pytorch.org/docs/stable/generated/torch.nn.Conv2d.html)

```python
model = nn.Sequential(
    nn.Conv2d(1, 8, kernel_size=3, padding=1),
    nn.ReLU(),
    nn.AdaptiveAvgPool2d(1),
    nn.Flatten(start_dim=1),
    nn.Linear(8, 2),
)

one_image = train_x[:1]
features = one_image
for layer in model:
    features = layer(features)
    print(type(layer).__name__, tuple(features.shape))
```

| 经过的层 | 一张图的输出 | 可以怎样理解 |
| --- | --- | --- |
| Conv2d | `(1, 8, 12, 12)` | 每个核独立给图中每个位置打分，得到 8 张图 |
| ReLU | `(1, 8, 12, 12)` | 把负响应置零，让强正响应保留下来 |
| AdaptiveAvgPool2d | `(1, 8, 1, 1)` | 每张特征图取平均，得到这种特征在整图上的平均响应 |
| Flatten | `(1, 8)` | 保留批次维，把最后两个长度为 1 的维度展开 |
| Linear | `(1, 2)` | 综合 8 个特征，分别给横线和竖线打分 |

平均池化在这个任务里有个具体用途。如果“竖边”特征沿着一列有强响应，把线平移几格，那列的响应也会移动，但整张特征图的平均值可以基本不变。如果任务改成报告白线在哪一列，这一步就会丢掉需要的位置信息。

## 3. 怎样把随机的卷积核训练成分类器

`model(train_x)` 为每张图片给出两个原始分数。`CrossEntropyLoss` 用正确类别的编号检查这些分数，正确类别相对另一类的分数越高，损失越小。它直接接收原始分数。`backward()` 计算各参数对损失的影响，`optimizer.step()` 据此更新卷积核和最后的分类层。

```python
loss_fn = nn.CrossEntropyLoss()
optimizer = torch.optim.Adam(model.parameters(), lr=0.03)
model.train()
for step in range(100):
    optimizer.zero_grad()
    scores = model(train_x)
    loss = loss_fn(scores, train_y)
    loss.backward()
    optimizer.step()

model.eval()
with torch.no_grad():
    predicted = model(test_x).argmax(dim=1)
    print("测试集答对张数", (predicted == test_y).sum().item(), "/", len(test_y))

    horizontal = torch.zeros(1, 1, 12, 12)
    horizontal[:, :, 3, :] = 1
    vertical = horizontal.transpose(2, 3)
    names = ["横线", "竖线"]
    for image in (horizontal, vertical):
        print(names[model(image).argmax(dim=1).item()])
```

最后两行应该依次是「横线」「竖线」。这对图片亮像素的个数和总亮度完全相同，只交换了行和列。能把它们分开，说明模型的判断用到了像素的排列。你还可以把行号 3 改成 8，检查改变位置会不会改变分类。

卷积复用的是空间中各个窗口的计算。下一篇转向按先后顺序采集的数据，看看同一层怎样在不同时间步上重复使用。[RNN 循环神经网络](/zh/blog/basic-rnn/)
