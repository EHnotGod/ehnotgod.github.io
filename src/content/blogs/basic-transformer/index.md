---
title: "Transformer 与自注意力"
publishDate: 2026-11-28
description: "用 PyTorch 标准 Transformer 层从两条记录里查颜色。通过换问题、换顺序和检查掩码，理解自注意力实际读到了什么。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

桌上有甲、乙两个盒子，各装一张色卡。把记录写成五项：`甲 红 乙 蓝 查甲`。正确答案是红。如果最后一项改为 `查乙`，答案就变成蓝。现在交换两条记录的顺序，`乙 蓝 甲 红 查乙` 的答案仍然是蓝。

这个任务需要把“查哪个盒子”“盒子在哪”“盒子后面是什么颜色”联系起来。Transformer 用**自注意力**让序列中不同位置交换信息。本篇直接调用 PyTorch 的标准 Transformer 层，训练一个回答查色问题的模型。下面代码按顺序运行，只依赖 `torch`。

## 1. 给模型一条记录，它实际收到什么

先把每一项看作一个 token，也就是序列中的一个基本单位。我们的词表一共七项，编号仅用于查表。`nn.Embedding` 给每个编号分配一排可学习的数字，使同一个词每次都能找到同一份初始表示。

```python
import torch
from torch import nn

torch.manual_seed(9)
torch.set_num_threads(1)
vocab = ["甲", "乙", "红", "绿", "蓝", "查甲", "查乙"]
token_id = {word: i for i, word in enumerate(vocab)}
colors = ["红", "绿", "蓝"]

def encode(words):
    return [token_id[word] for word in words.split()]

example = torch.tensor([encode("甲 红 乙 蓝 查甲")])
print(example.tolist())   # [[0, 2, 1, 4, 5]]
```

这里有一个细节。如果把「甲 红 乙 蓝」改成「甲 蓝 乙 红」，出现的词完全一样，箱子和颜色的对应关系却变了。因此除了词本身，还要给每个位置一份表示。代码里会把**词向量和位置向量相加**，让“排第二的红”和“排第四的红”进入网络时就有所区别。

## 2. 最后一个位置怎样向前面取信息

想象正在更新「查甲」所在的位置。它先产生一组用于匹配的数，叫**查询** $Q$。每个可见位置也产生两组数，分别叫**键** $K$ 和**值** $V$。查询和各个键的匹配程度决定关注比例，然后用这一组比例把各位置的值加起来。若两个位置的比例分别是 0.8 和 0.2，第一个位置就为这次读出的结果贡献八成。模型在训练时学习怎样生成这些查询、键和值。

![输入生成查询、键、值，各注意力头分别计算位置权重，最后拼接回原来的宽度。](./images/multihead-attention-shapes.png)

图中的“头”是几组分别学习的注意力。下面让每项有 16 个特征，并分成 2 个头，每头宽度为 8。每一层还包含前馈网络，用来加工每个位置聚合到的信息。层层相接之后，末尾的问题可以读到已经带有前文线索的颜色表示。

```python
class BoxReader(nn.Module):
    def __init__(self):
        super().__init__()
        self.word = nn.Embedding(len(vocab), 16)
        self.position = nn.Embedding(5, 16)
        layer = nn.TransformerEncoderLayer(
            d_model=16, nhead=2, dim_feedforward=32,
            dropout=0.0, batch_first=True,
        )
        self.encoder = nn.TransformerEncoder(layer, num_layers=2)
        self.answer = nn.Linear(16, len(colors))

    def read(self, ids):
        steps = ids.size(1)
        positions = torch.arange(steps, device=ids.device)
        x = self.word(ids) + self.position(positions)
        blocked = torch.ones(steps, steps, dtype=torch.bool, device=ids.device).triu(1)
        return self.encoder(x, mask=blocked)

    def forward(self, ids):
        return self.answer(self.read(ids)[:, -1])

model = BoxReader()
print(model.read(example).shape, model(example).shape)
```

输入 `(1, 5)` 经过查表变成 `(1, 5, 16)`。每层 Transformer 在五个位置间传递信息，输出仍是 `(1, 5, 16)`。取 `[:, -1]` 得到「查甲」读完上下文后的 16 个数。最后的线性层给红、绿、蓝各打一个分，形状为 `(1, 3)`。[TransformerEncoderLayer 参数说明](https://docs.pytorch.org/docs/stable/generated/torch.nn.TransformerEncoderLayer.html)

## 3. 为什么颜色能看见前面的盒名

我们选择按录入顺序处理这张记录。比如第二项「红」可以读取第一项「甲」，第五项「查甲」可以读取前面所有项。这个可见范围由**因果掩码**规定。单纯做整条记录的分类也可以用双向注意力。这里采用从左向右的可见范围，便于检验追加新消息时旧位置的结果是否稳定。

![每一行对应一个发起查询的位置。对角线和左下方可见，如果可见位置得分相同就均分权重。](./images/causal-mask-weights.png)

图中画的是四个位置，本例扩成五个，规则相同。看图的第三行，第三个位置能看到前三项。代码中的 `triu(1)` 则标出严格上三角，也就是图里被挡住的部分。在 `nn.TransformerEncoder` 的布尔掩码中，`True` 表示禁止读取。颜色和盒名的配对需要模型通过训练学会，掩码只规定哪些位置有机会互相传递信息。[PyTorch 的 Transformer 掩码约定](https://docs.pytorch.org/docs/stable/generated/torch.nn.Transformer.html)

## 4. 训练并检查模型有没有听懂问题

这个小游戏的规则很小。两个盒子各有三种颜色、记录有两种顺序、问题有两种，一共 $3\times3\times2\times2=36$ 种输入。我们让模型练完全部组合，检查它是否学会在这张有限的表上答题。这里报告的是对这 36 道题的掌握情况。

```python
questions, labels = [], []
for a in colors:
    for b in colors:
        for record in (f"甲 {a} 乙 {b}", f"乙 {b} 甲 {a}"):
            for query, correct in (("查甲", a), ("查乙", b)):
                questions.append(encode(f"{record} {query}"))
                labels.append(colors.index(correct))

x = torch.tensor(questions)
y = torch.tensor(labels)
optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
criterion = nn.CrossEntropyLoss()
model.train()
for step in range(240):
    optimizer.zero_grad()
    scores = model(x)
    loss = criterion(scores, y)
    loss.backward()
    optimizer.step()

model.eval()
with torch.no_grad():
    print("答对题数", (model(x).argmax(1) == y).sum().item(), "/", len(y))
    prompts = ["甲 红 乙 蓝 查甲", "甲 红 乙 蓝 查乙", "乙 蓝 甲 红 查乙"]
    batch = torch.tensor([encode(text) for text in prompts])
    for text, choice in zip(prompts, model(batch).argmax(1).tolist()):
        print(text, "→", colors[choice])
    states = model.read(batch)
    torch.testing.assert_close(states[0, :4], states[1, :4])
```

三道题应该依次回答「红、蓝、蓝」。前两道只替换问题，输出要跟着变。后两道只交换完整记录的顺序，输出要保持一致。最后一行检查另一件事：前两道题前四项完全相同，因果掩码生效时，这四个位置的表示也应相同。这样既检查了模型给出的答案，也检查了实现是否遵守预设的读取范围。

如果把这个模型改成逐项预测，分类头可以作用在 `self.read(ids)` 的**所有**位置。输出就会从每条记录的三个颜色分数变成每个位置的一组分数；再将目标换成下一个 token 的编号，并让输出层覆盖整个词表，就得到了训练下一项预测模型所需的输入输出形式。

回到[基础模型算法合集](/zh/collection/basic-model-algorithms/)，可以对照 CNN 怎样读局部窗口，RNN 和 LSTM 怎样传递状态，以及 Transformer 怎样让一个位置直接读取其他位置。
