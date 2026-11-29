---
title: "CNN 卷积神经网络"
publishDate: 2026-11-28
description: "从黑白分界、轮廓检测和均值模糊看懂卷积，再用 PyTorch 的卷积、池化、激活、BatchNorm 和 Dropout 训练图像分类器。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

给你一张黑底白线的图片，怎样判断线是横的还是竖的？只把所有像素的亮度加起来，两张图可能得到完全相同的数。方向藏在**相邻像素怎样排列**这件事里。卷积神经网络（CNN）的第一步，就是在图上反复问一个局部问题，例如“这个位置的左边和右边，亮度差多少？”

本文参考飞桨 AI Studio 的《常用的基础组网模块》。先给卷积层指定几组已知的权重，观察它们究竟能测出什么，最后让一个小网络从带标签的图片中学习自己的权重。下文所有代码块按顺序运行即可，只需 Python 和 PyTorch，图片由程序生成，CPU 就能完成。[原始 Notebook 项目](https://aistudio.baidu.com/projectdetail/7449982)

## 1. 一张图怎么变成一张特征图

灰度图可以看成一张数字表，每格是一个像素。下图左边蓝框圈出两行两列。把框里的四个数分别乘上中间小表对应的数，再把四项相加，就得到右边的第一格。

![一个 2×2 卷积核盖住输入左上角，四项相乘再相加，得到输出左上角的 −2。](./images/convolution-sliding-window.png)

蓝框里，左列是 1 和 5，右列是 2 和 6。小表给左列的权重是 +1，给右列的是 −1，于是结果为 $(1+5)-(2+6)=-2$。框向右移一格，用**同一组权重**算第二格。一路扫过图像，所有得分按位置排好，就得到一张**特征图**。中间那张小表叫**卷积核**，在每个位置重复使用它叫**权重共享**。

### 实验一 · 哪些窗口碰到了黑白分界

把问题缩成一行更好观察。输入左边三个像素亮、右边三个暗，窗口长三个像素，分别乘以 `[1, 0, -1]`。先预测结果里会有几个非零值，再运行。

```python
import torch
from torch import nn

torch.manual_seed(7)
torch.set_num_threads(1)

stripe = torch.tensor([1., 1., 1., 0., 0., 0.]).reshape(1, 1, 1, 6)
edge = nn.Conv2d(1, 1, kernel_size=(1, 3), bias=False)
with torch.no_grad():
    edge.weight.copy_(torch.tensor([1., 0., -1.]).reshape_as(edge.weight))
    print(edge(stripe).flatten().tolist())
```

输出是 `[0.0, 1.0, 1.0, 0.0]`。第一个窗口 `[1, 1, 1]` 两端一样亮，得 0。接下来的 `[1, 1, 0]` 和 `[1, 0, 0]` 都跨过分界，得 1。最后的 `[0, 0, 0]` 又回到 0。所以**一条边会点亮两个输出位置**。把输入的黑白互换再算一次，中间两个数就会变成 −1，符号记录了亮度变化的方向。

这里输入形状 `(1, 1, 1, 6)` 依次表示**图片张数、每张的通道数、高、宽**，常简写成 `N, C, H, W`。`bias=False` 省去了每个位置最后加上的常数，让结果正好等于两端的差。整个滑窗计算都由 `nn.Conv2d` 完成。

## 2. 一层卷积看多远，会输出多大的图

观察上面的六个像素。窗口宽 3，每次移 1 格，只能从第 1、2、3、4 格起步，所以输出宽 4。调整卷积层时，先用这种“数起点”的办法理解两个参数。

| 同一行六个像素，核宽均为 3 | 可以怎么放窗口 | 输出宽度 |
| --- | --- | --- |
| `padding=0, stride=1` | 每次挪一格，有四个完整窗口 | 4 |
| `padding=1, stride=1` | 两端各补一格，共八格可用 | 6 |
| `padding=1, stride=2` | 在补好的八格里，每次挪两格 | 3 |

**填充**（padding）决定边缘外用什么数，默认补零。**步幅**（stride）决定窗口相邻两次停在哪里。对普通卷积（`dilation=1`），输入一边长 $L$，两端各补 $P$ 格，核长 $K$，步幅 $S$，这一边的输出长度就是

$$
L_{\mathrm{out}}=\left\lfloor\frac{L+2P-K}{S}\right\rfloor+1.
$$

高度和宽度分别算。向下取整是因为末尾剩下的空间可能放不下一个完整窗口。把两层这样的卷积叠起来，第一层每格观察原图的 $3\times3$ 区域，第二层再看第一层相邻的 $3\times3$ 格。两层步幅都是 1 时，原图上这些区域重叠起来覆盖 $5\times5$。这个**可能影响某个输出的原图范围**叫感受野。

### 彩色图需要多少个核

一张 RGB 图的每处有红、绿、蓝三个数。普通卷积要产生**一个**输出通道，就给三个输入通道各配一片权重，然后把三个通道的乘加结果相加。要学习**八种**特征，就准备八组这样的权重，输出八张特征图。比如 `nn.Conv2d(3, 8, 3, padding=1)` 的权重形状是 `(8, 3, 3, 3)`，共有 216 个权重，默认另有 8 个偏置。同时输入十张图，输出的第一维变成 10，这 224 个参数仍由所有图片共享。[PyTorch Conv2d](https://docs.pytorch.org/docs/stable/generated/torch.nn.Conv2d.html)

## 3. 在同一张图上找轮廓、做模糊

### 实验二 · 哪里和周围的亮度不同

下面造一张小房子的 RGB 图。屋顶、墙面和门有不同颜色，再叠一层轻微噪声。这样可以逐像素核对实验，也不用另外下载照片。

```python
rows, cols = torch.meshgrid(torch.arange(48), torch.arange(48), indexing="ij")
rgb = torch.full((1, 3, 48, 48), 0.10)
wall = (rows >= 23) & (rows < 40) & (cols >= 12) & (cols < 36)
roof = (rows >= 9) & (rows <= 24) & ((cols - 24).abs() <= rows - 9)
door = (rows >= 30) & (rows < 40) & (cols >= 21) & (cols < 27)
for region, color in [(wall, [0.80, 0.72, 0.48]),
                      (roof, [0.88, 0.32, 0.20]),
                      (door, [0.23, 0.18, 0.12])]:
    rgb[0, :, region] = torch.tensor(color)[:, None]
noise = torch.randn(1, 1, 48, 48, generator=torch.Generator().manual_seed(5))
rgb = (rgb + 0.05 * noise).clamp(0, 1)

outline = nn.Conv2d(3, 1, 3, padding=1, padding_mode="replicate", bias=False)
kernel = torch.tensor([[-1., -1., -1.], [-1., 8., -1.], [-1., -1., -1.]])
with torch.no_grad():
    outline.weight.copy_((kernel / 24).expand_as(outline.weight))
    edges = outline(rgb)
print(tuple(edges.shape))   # (1, 1, 48, 48)
```

先看一个颜色通道。中心像素乘 8，再减去八个邻居的总和。如果中心和四周同色，正负项恰好抵消。代码中除以 24，相当于先在每个通道计算“中心减去八邻居的平均”，再把 RGB 三个结果平均。屋顶斜边和门框的响应会比较强，平坦墙面的响应较弱。`padding_mode="replicate"` 用最近的边缘像素填充，能避免黑色填充额外制造一圈边线。

### 实验三 · 把每个点换成邻域的平均亮度

换一组权重，目的也随之改变。这次取灰度图上相邻的 25 个值，每个都乘 $1/25$。一个孤立亮点被分到周围多个位置，噪点会变淡，门的边界也会变软。

```python
gray = rgb.mean(dim=1, keepdim=True)
blur = nn.Conv2d(1, 1, 5, padding=2, padding_mode="replicate", bias=False)
with torch.no_grad():
    blur.weight.fill_(1 / 25)
    smooth = blur(gray)
print(tuple(smooth.shape))  # (1, 1, 48, 48)
```

![同一张带噪声的小房子依次显示为 RGB 输入、轮廓响应的绝对值、灰度输入和均值模糊结果。](./images/filter-comparison.png)

图中第二格取轮廓响应的绝对值，并把最大值显示为白色。留意屋顶之外的散点，噪声也是局部亮度变化，也会被轮廓核检出。对比第三、四格，均值核抹平了这些散点，同时损失了细节。到这里，卷积层已经实现了三种可以解释的效果。真正训练 CNN 时，我们把“该找什么”交给带标签的样本来决定。

## 4. 卷积之后还需要哪些层

### 池化汇总一小块区域，激活函数决定怎样传递响应

假设一张特征图有一块是 `[[0, 2], [1, 5]]`。取最大值得 5，回答的是“这一带最强的响应有多大”。取平均值得 2，回答的是“这一带的整体响应有多强”。下面两个算子都把四个数压成一个数，每个通道分别计算。若输入是 `12×12`，用 `2×2` 窗口且步幅为 2，输出就是 `6×6`。

```python
patch = torch.tensor([[[[0., 2.], [1., 5.]]]])
print(nn.MaxPool2d(2)(patch).item(), nn.AvgPool2d(2)(patch).item())  # 5.0 2.0

scores = torch.tensor([-2., 0., 2.])
print(nn.ReLU()(scores).tolist())        # [0.0, 0.0, 2.0]
print(nn.Sigmoid()(scores).round(decimals=3))
```

最大池化会丢掉最大值在这四格中的确切位置。做分类时，这有助于容忍特征在窗口内的小幅移动。如果卷积之间一直只做乘加，多层的计算仍可合并成一次线性变换（有偏置时为仿射变换）。ReLU 在零处分段，让网络能针对不同输入作不同响应。上例的 Sigmoid 则给出约 `[0.119, 0.500, 0.881]`。它把输入压到 0 和 1 之间，输入绝对值很大时曲线变平，继续改变输入对输出的影响很小。下面的卷积块选用 ReLU。

### BatchNorm 和 Dropout 在训练与预测时做什么

假设训练中有个通道经常输出很大的数，另一通道的响应集中在零附近。`nn.BatchNorm2d(C)` 在训练时分别统计每个通道，把该批次所有图片与空间位置上的响应放到相近的数值尺度，再由可学习的缩放和平移调节。比如输入 `(32, 8, 12, 12)`，每个通道用 $32\times12\times12$ 个数算自己的均值和方差，一共有 8 组。默认设置下，预测用训练期间累积的统计量。[PyTorch BatchNorm2d](https://docs.pytorch.org/docs/stable/generated/torch.nn.BatchNorm2d.html)

Dropout 用来减少分类器对少数特征的依赖。`nn.Dropout(0.25)` 在训练时让每个输入元素以 25% 的概率变成零，保留下来的数乘以 $1/0.75$，保持期望值。`model.eval()` 会同时让 Dropout 直接传递输入、让 BatchNorm 使用累积统计量。`torch.no_grad()` 只负责关闭梯度记录，预测时通常两者一起用。[PyTorch Dropout](https://docs.pytorch.org/docs/stable/generated/torch.nn.Dropout.html)

可以在一个小批次上分别观察这两个操作。下面的一个通道里有四个响应，两个为 1，两个为 3。它们的均值是 2，方差是 1，因此第一次训练时归一化的结果接近两个 −1 和两个 +1。

```python
responses = torch.tensor([1., 1., 3., 3.]).reshape(2, 1, 1, 2)
norm = nn.BatchNorm2d(1)
drop = nn.Dropout(p=0.5)
with torch.no_grad():
    print(norm(responses).flatten().round(decimals=3))
    ones = torch.ones(12)
    print(drop(ones))       # 训练时，每项要么变成 0，要么放大成 2
    drop.eval()
    print(drop(ones))       # 预测时，十二项都是 1
```

训练时被置零的具体位置会变。把同一个输入交给 `drop` 两次，有机会得到不同的输出。这也说明为什么训练完应当先切到预测模式，再比较两张图的分类结果。

## 5. 把这些层接起来，训练横线和竖线分类器

现在给网络许多带噪声的 `12×12` 灰度图，每张图随机画一条白线。标签 0 表示横线，1 表示竖线。下面的卷积核从随机权重开始，网络只能从图片和正确标签之间的对应关系中学习。

```python
def make_lines(count, seed):
    rng = torch.Generator().manual_seed(seed)
    images = 0.12 * torch.randn(count, 1, 12, 12, generator=rng)
    labels = torch.randint(2, (count,), generator=rng)
    positions = torch.randint(1, 11, (count,), generator=rng)
    for image, label, position in zip(images, labels.tolist(), positions.tolist()):
        if label == 0:
            image[0, position, :] += 1
        else:
            image[0, :, position] += 1
    return images, labels

torch.manual_seed(7)
model = nn.Sequential(
    nn.Conv2d(1, 8, 3, padding=1, bias=False),
    nn.BatchNorm2d(8),
    nn.ReLU(),
    nn.MaxPool2d(2),
    nn.Conv2d(8, 16, 3, padding=1),
    nn.ReLU(),
    nn.AdaptiveAvgPool2d(1),
    nn.Flatten(1),
    nn.Dropout(0.25),
    nn.Linear(16, 2),
)
```

跟着一张图走一次。第一层输出 8 张 `12×12` 特征图，BatchNorm 和 ReLU 都保留形状。最大池化把每张图缩到 `6×6`。第二层卷积在这个较粗的网格上组合邻近线索，输出 16 张 `6×6` 特征图。`AdaptiveAvgPool2d(1)` 把每张图的 36 个响应取平均，表示这种特征在图上整体有多强。`Flatten(1)` 把每个样本整理成 16 个数，线性层据此给两个方向各打一个分。

```python
train_x, train_y = make_lines(192, seed=1)
test_x, test_y = make_lines(96, seed=2)
optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
loss_fn = nn.CrossEntropyLoss()

model.train()
for step in range(100):
    optimizer.zero_grad()
    loss = loss_fn(model(train_x), train_y)
    loss.backward()
    optimizer.step()

model.eval()
with torch.no_grad():
    predictions = model(test_x).argmax(dim=1)
    print("测试集答对张数", (predictions == test_y).sum().item(), "/", len(test_y))
    line = torch.zeros(1, 1, 12, 12)
    line[:, :, 3, :] = 1
    pair = torch.cat([line, line.transpose(2, 3)])
    names = ["横线", "竖线"]
    print([names[i] for i in model(pair).argmax(dim=1).tolist()])
```

`CrossEntropyLoss` 接收两个原始类别分数和一个整数标签。`backward()` 计算哪些参数会怎样影响损失，`step()` 更新它们。在本例的固定种子下，模型答对了 96 张测试图中的 96 张。最后两张图片的亮像素数量和总亮度完全相同，只交换了行和列。预期依次得到「横线、竖线」。把行号 3 改成 8 再试一次，观察分类是否跟着位置变化。

## 6. 读懂一个新网络的两道练习

**一次卷积要做多少次乘加？** 给 `nn.Conv2d(3, 64, 3, padding=1)` 输入 `(10, 3, 224, 224)`。一个输出点要取 3 个通道、每个通道 9 个数，共 27 次乘法。整批会产生 $10\times64\times224\times224$ 个输出点，按直接滑窗算法计算，共需 **867,041,280 次乘法**。求和需要每点 26 次加法，若再加偏置则为 27 次。这层可训练的数一共只有 $64\times(27+1)=1792$ 个。参数少而计算量大，原因就是同一组参数会在许多位置重复使用。

**再试着填写形状。** 把同样大小的 RGB 输入送入两组“`5×5` 卷积、ReLU、`2×2` 最大池化”。两个卷积的步幅都是 1、填充都是 2，输出通道依次为 6、16，两个池化的步幅都是 2。遮住下表最后一列，先推一遍高宽什么时候减半，然后检查全连接层的输入长度。

| 层 | PyTorch 权重形状 | 输出形状 |
| --- | --- | --- |
| 第一次卷积和 ReLU | `(6, 3, 5, 5)` | `(10, 6, 224, 224)` |
| 第一次池化 | 无 | `(10, 6, 112, 112)` |
| 第二次卷积和 ReLU | `(16, 6, 5, 5)` | `(10, 16, 112, 112)` |
| 第二次池化 | 无 | `(10, 16, 56, 56)` |
| 展平并接 64 个输出的线性层 | `(64, 50176)` | `(10, 64)` |
| 再接一个输出的线性层 | `(1, 64)` | `(10, 1)` |

第一层全连接的输入长度来自 $16\times56\times56=50176$。遇到卷积接全连接层时的形状报错，沿着这张表从输入往下查，通常就能找到漏算的一次池化或一个通道维。

下一篇把“在不同位置使用同一组权重”放到时间轴上，看模型怎样读懂一段温度变化。[RNN 循环神经网络](/zh/blog/basic-rnn/)
