---
title: "Transformer 与自注意力"
publishDate: 2026-11-28
description: "用两个测站的读数手算一次注意力，再把同一套计算放回句子，看 Transformer 怎样读前文、预测下一项。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

读到「我把冰块放进杯子，它慢慢融化了」时，你能理解「它」说的是冰块。可是在「它」旁边，离得最近的名词是杯子。对一个读句子的程序来说，只看最近一个词容易漏掉线索。它需要一种办法，让当前位置能回到前面，按需要多取一点这里的信息，少取一点那里的信息。

这个动作叫**注意力**。先把句子放一边。词的含义很难用一个数手算，温度却可以。我们用两个位置、两个读数来算一次「多取一点」究竟是什么意思。

## 把两个读数合成一个数

假设第一条记录来自上游测站，读数是 18 度。第二条来自下游，读数是 30 度。我们要给第二条记录添一项参考值，让它更多地参考上游。如果两处各占一半，结果就是 24 度。如果上游占八成、下游占两成，结果就是 $0.8\times18+0.2\times30=20.4$ 度。**权重**就是这两个比例。

现在的问题变成了「怎样从输入算出这两个比例」。给每条记录准备三样东西。

| 名字 | 在测站例子里做什么 |
| --- | --- |
| 查询 $Q$（query） | 当前位置发出的查找条件。这里取第二个位置的查询，想多参考上游。 |
| 键 $K$（key） | 每个位置用来匹配条件的线索。用查询和每个键分别算一个匹配分。 |
| 值 $V$（value） | 实际取回的内容。这里是两站的温度 18 和 30。 |

为了能手算，我们给第二个位置的查询填 1，给上游和下游的键分别填 2 和 0。每个查询和键都只有一个数，匹配分就是它们的乘积，分别为 2 和 0。把匹配分换成比例的一种办法叫 **softmax**。先对两数分别取指数，得到大约 7.39 和 1，再各自除以总和 8.39。两边于是分别占 88.1% 和 11.9%。

```python
from math import exp

query = 1
keys = [2, 0]
temperatures = [18, 30]
scores = [query * key for key in keys]
shares = [exp(score) for score in scores]
total = sum(shares)
weights = [share / total for share in shares]
reading = sum(w * temp for w, temp in zip(weights, temperatures))
print([round(w, 3) for w in weights], round(reading, 2))
```

结果是 `[0.881, 0.119] 19.43`，确实更靠近上游的 18 度。只改一处，把 `query` 改成 0，先猜输出。两个匹配分现在都是 0，取指数后都是 1，权重就都成了 0.5，读数回到 24 度。温度、键都没动，换个查询便能读出另一份结果。

## 把同一套计算放回句子

程序会先把文字切成它能处理的小片段，叫 **token**。一个片段可能是一个字，也可能包含几个字。每个片段查表得到一排数，用来表示它的特征。刚才的值只有「温度」一项，现在的值有许多项。算加权平均时，每项都沿用同一组位置权重，最后得到的仍是一排数。

回到「冰块……杯子，它慢慢融化了」。若要更新「它」的表示，就用这个位置的查询去和每个可见位置的键打分。如果某个头给「冰块」较高的权重，「冰块」位置的值就能较多地进入「它」的新表示。这里演示的是信息怎样到达另一个位置，具体哪一层会给哪个词多少权重，要由训练决定。

现在让句子里的**每个位置**都像「它」那样，轮流当一次提问方。查询、键和值全从这同一句话生成，这就是**自注意力**。「多头」表示模型可以同时做几组这样的计算，各组都有自己学的查询、键和值，最后把几份结果合起来。

## 补下一个词时，能看见哪些位置？

假如给模型「我、爱、吃、梨」四个位置，要求它读到「吃」时预测「梨」。训练时整句话已经在电脑里。若第三个位置可以取第四个位置的值，答案就会混进输入。于是给每个位置规定能回看的范围，这张可见范围表叫**因果掩码**。

![左图每行对应一个正在提问的位置，右图显示可见位置打分相同时各占的比例。](./images/causal-mask-weights.png)

看左图第三行。前三格可见，最后一格被挡住。再看右图第三行，**如果前三个匹配分恰好相同**，它们各分到三分之一，第四个权重为零。模型学会匹配后，前三个比例可以改变，第四个仍是零。这样同一句训练材料就能给出多道练习题，比如读「我」猜「爱」，读「我爱」猜「吃」。

## 怎样从一次加权平均走到预测？

自注意力只完成了从其他位置取信息这一步。一个 Transformer 层接下来还让每个位置自己加工取回的特征，这部分叫**前馈网络**。层里会把已有的表示加回来（**残差连接**），也会调整一排数的尺度（**归一化**）。把这样的层叠起来，下一层就可以根据已经吸收过上下文的表示，再决定去哪里取信息。

做下一个词预测时，最上层把当前位置的表示换算成词表里每个候选项的分数。训练时用真正的下一项检查这些分数，调节包括查询、键和值在内的权重。生成时选出一项，接到已有文字后面，再算下一次。文末的实验把词表缩成十个数字，给它 `8, 9, 0, 1`，就能直接检查它会不会接出 2。

想看矩阵写法，可以把下面公式里的每一行看成刚才的一个测站。先认出「打分、换比例、取值」这三步，再看形状就容易多了。

## 选读 · 让所有位置一次完成查询

同一条长度为 $T$ 的序列表示为矩阵 $X$，每行对应一个 token。由三组可训练的投影生成查询（query）、键（key）和值（value）。

$$
Q=XW_Q,\qquad K=XW_K,\qquad V=XW_V.
$$

第 $i$ 行的查询 $q_i$ 和第 $j$ 行的键 $k_j$ 做点积，得到位置 $i$ 给位置 $j$ 的分数。对固定的 $i$，softmax 沿着所有可见的 $j$ 做归一化。然后用这些权重加权求和读出 $V$。

$$
S=\frac{QK^{\mathsf T}}{\sqrt{d_k}},\qquad
A=\operatorname{softmax}_{\text{键维}}(S),\qquad
Y=AV.
$$

$d_k$ 是单个查询或键向量的宽度。若其各分量近似独立且方差为 1，点积的方差量级为 $d_k$。除以 $\sqrt{d_k}$ 能让分数的尺度更稳定，减少 softmax 因分数过大而过早变得尖锐。

### 把读数扩展为两个特征

让一个查询 $q=[1,0]$ 对两个键 $[1,0]$ 和 $[0,1]$ 打分。缩放后的分数是 $[1/\sqrt{2},0]$，softmax 后的权重约为 $[0.670,0.330]$。若两个值向量为 $[2,0]$ 和 $[0,4]$，加权输出约为 $[1.340,1.320]$。换一个查询，两个键和值可以保持原样，读到的信息比例会变化。

### 多头注意力里的形状

设批大小为 $B$，序列长度为 $T$，模型宽度为 $d$，头数为 $H$，每头宽度 $d_h=d/H$。常见实现先把每个位置投影成 $3d$，沿最后一维拆成三份，再给三份各自拆头。

| 中间量 | 形状 | 最后一维的含义 |
| --- | --- | --- |
| 输入表示 | `(B, T, d)` | 每个 token 的特征 |
| 每个 Q、K、V | `(B, H, T, d_h)` | 单个头的特征 |
| `Q @ K.transpose(-1, -2)` | `(B, H, T, T)` | 每个查询对所有键的打分 |
| 每个头的加权读出 | `(B, H, T, d_h)` | 当前头读取到的信息 |
| 合并各头并做输出投影 | `(B, T, d)` | 下一层接收的特征 |

![多头注意力张量流程。输入投影成 Q、K、V 并分别拆头，各头算完注意力再拼回原来的模型宽度。](./images/multihead-attention-shapes.png)

每个头有自己的投影子空间和权重矩阵。算完各头后，先把头拼回特征维，再由输出投影混合。下方代码用一次线性层计算三份投影，数学上等价于先独立算三次再拼起来。

## 选读 · 掩码与位置信息

### 因果掩码和 padding 掩码

预测下一个 token 时，第 $i$ 个查询只能读取下标 $j\leq i$ 的键。对于四个位置，下面的矩阵用 1 表示可见。

$$
M=
\begin{bmatrix}
1&0&0&0\\
1&1&0&0\\
1&1&1&0\\
1&1&1&1
\end{bmatrix}.
$$

先把不可见位置的分数设为 $-\infty$，再对键维做 softmax。掩掉的位置权重为零，可见的位置重新归一化。如果某一行的键全被掩掉，手写 softmax 可能产生 `NaN`，需要避免该行或显式处理。

padding 掩码负责从注意力里排除补齐位置，因果掩码负责排除未来位置，二者可以同时使用。若训练标签也被补齐，应在损失计算时跳过这些目标。调用框架接口时，需要确认布尔掩码中 `True` 的语义。比如 `scaled_dot_product_attention` 用 `True` 表示允许参与，而 `nn.MultiheadAttention` 的布尔 `attn_mask` 用 `True` 表示禁止参与。[PyTorch SDPA](https://docs.pytorch.org/docs/stable/generated/torch.nn.functional.scaled_dot_product_attention.html) · [PyTorch MultiheadAttention](https://docs.pytorch.org/docs/stable/generated/torch.nn.MultiheadAttention.html)

### 怎样把位置带进模型

没有位置输入、也没有掩码的自注意力会随着输入重排而重排输出。为了让模型区分相同 token 出现的不同位置，可以在 token embedding 上加位置向量。原论文用不同频率的正弦和余弦构造固定编码。

$$
\begin{aligned}
PE(p,2i)&=\sin\bigl(p/10000^{2i/d}\bigr),\\
PE(p,2i+1)&=\cos\bigl(p/10000^{2i/d}\bigr).
\end{aligned}
$$

下方示例用可学习的位置表 `nn.Embedding(max_len, d)`，便于直接观察位置张量如何与 token 张量相加。它最多支持表中已经定义的位置。[原论文的位置编码一节](https://arxiv.org/html/1706.03762v7#S3.SS5)

## 选读 · 从注意力到 Transformer 层

注意力在不同位置之间混合信息。前馈网络（FFN）则在每个位置上独立做两次线性映射，中间接非线性，通常先从 $d$ 扩充到 $d_{\mathrm{ff}}$，再投影回 $d$。同一层内所有位置共享 FFN 的参数。

原论文把 LayerNorm 放到残差相加之后。下方实现采用先归一化再进入子层的 Pre-Norm 形式。

$$
\begin{aligned}
U &= X+\operatorname{Attention}(\operatorname{LN}_1(X)),\\
Y &= U+\operatorname{FFN}(\operatorname{LN}_2(U)).
\end{aligned}
$$

两个子层都返回 `(B, T, d)`，才能与输入逐元素相加。LayerNorm 在这里沿每个位置的特征维做归一化。堆多层时，上一层的输出就是下一层的输入。

常见用途可以按注意力连接方式区分。

| 结构 | 位置之间如何连接 | 常见任务 |
| --- | --- | --- |
| 仅编码器 | 输入 token 可在有效范围内相互读取 | 分类、文本表征 |
| 仅解码器 | 每个位置只能读自身和前文 | 自回归生成 |
| 编码器—解码器 | 解码器用因果自注意力，并通过交叉注意力读取编码结果 | 翻译、条件生成 |

在交叉注意力中，$Q$ 来自解码器，$K$ 和 $V$ 来自编码器，两边序列长度可以不同。得分矩阵对应目标位置与源位置之间的关系。

## 动手训练 · 让模型接着数数

下面实现多头自注意力、一个解码器块、token 与位置 embedding，以及预测下一项的训练循环。玩具序列形如 `8, 9, 0, 1, 2`，学习目标是每个位置预测循环计数的下一项。无需下载数据。

训练前先做因果性检查。保持前两个 token 不变，替换后两个 token，前两个位置的 logits 应保持一致。这个检查能抓出常见的掩码方向错误。

```python
import torch
from torch import nn
from torch.nn import functional as F

torch.manual_seed(4)
torch.set_num_threads(1)


class CausalAttention(nn.Module):
    def __init__(self, width, heads, max_len):
        super().__init__()
        if width % heads != 0:
            raise ValueError("Model width must be divisible by the number of heads")
        self.heads = heads
        self.head_dim = width // heads
        self.qkv = nn.Linear(width, 3 * width)
        self.out = nn.Linear(width, width)
        self.register_buffer(
            "visible", torch.ones(max_len, max_len, dtype=torch.bool).tril(),
            persistent=False,
        )

    def forward(self, x):
        batch, steps, width = x.shape
        blocks = self.qkv(x).chunk(3, dim=-1)
        q, k, v = (
            part.reshape(batch, steps, self.heads, self.head_dim).transpose(1, 2)
            for part in blocks
        )
        scores = (q @ k.transpose(-1, -2)) / self.head_dim ** 0.5
        scores = scores.masked_fill(~self.visible[:steps, :steps], float("-inf"))
        weights = scores.softmax(dim=-1)
        merged = (weights @ v).transpose(1, 2).reshape(batch, steps, width)
        return self.out(merged)


class DecoderBlock(nn.Module):
    def __init__(self, width, heads, max_len):
        super().__init__()
        self.ln1 = nn.LayerNorm(width)
        self.attention = CausalAttention(width, heads, max_len)
        self.ln2 = nn.LayerNorm(width)
        self.ffn = nn.Sequential(
            nn.Linear(width, 4 * width),
            nn.GELU(),
            nn.Linear(4 * width, width),
        )

    def forward(self, x):
        x = x + self.attention(self.ln1(x))
        return x + self.ffn(self.ln2(x))


class TinyDecoder(nn.Module):
    def __init__(self, vocab, width=32, heads=4, max_len=16):
        super().__init__()
        self.token = nn.Embedding(vocab, width)
        self.position = nn.Embedding(max_len, width)
        self.layers = nn.Sequential(
            DecoderBlock(width, heads, max_len),
            DecoderBlock(width, heads, max_len),
        )
        self.norm = nn.LayerNorm(width)
        self.classifier = nn.Linear(width, vocab)

    def forward(self, tokens):
        steps = tokens.size(1)
        if not 1 <= steps <= self.position.num_embeddings:
            raise ValueError("Sequence length is outside the learned position range")
        positions = torch.arange(steps, device=tokens.device)
        x = self.token(tokens) + self.position(positions)
        return self.classifier(self.norm(self.layers(x)))


vocab = 10
model = TinyDecoder(vocab)
with torch.no_grad():
    a = model(torch.tensor([[3, 4, 5, 6]]))
    b = model(torch.tensor([[3, 4, 1, 2]]))
    assert a.shape == (1, 4, vocab)
    torch.testing.assert_close(a[:, :2], b[:, :2])

steps = 8
train_starts = torch.randint(vocab, (32, 1))
train = (train_starts + torch.arange(steps + 1)) % vocab
x, y = train[:, :-1], train[:, 1:]
optimizer = torch.optim.AdamW(model.parameters(), lr=0.01)

for _ in range(60):
    optimizer.zero_grad()
    logits = model(x)
    loss = F.cross_entropy(logits.reshape(-1, vocab), y.reshape(-1))
    loss.backward()
    optimizer.step()

model.eval()
with torch.no_grad():
    prefix = torch.tensor([[8, 9, 0, 1]])
    next_token = model(prefix)[:, -1].argmax(dim=-1)
print("next token:", next_token.item())
```

`x` 和 `y` 都是 `(B, T)`。第 $t$ 个输入的标签是原序列的第 $t+1$ 个 token。损失把所有位置展平成一批分类样本，前向仍要靠掩码阻止模型读取标签位置。训练时，模型一次算出全部位置的 logits。生成时，要先选出一个新 token，再把它加入前缀继续预测。

## 选读 · 计算开销和生成时的 KV Cache

全长为 $T$ 的序列会产生 $H$ 个 $T\times T$ 的分数矩阵。按总模型宽度 $d$ 计算，点积和加权求和的主要开销为 $O(T^2d)$。查询、键、值和输出投影另外需要 $O(Td^2)$ 量级的计算。直接保存分数矩阵需要 $O(HT^2)$ 空间，更高效的内核可以减少中间矩阵的显存占用。[原论文的复杂度比较](https://arxiv.org/html/1706.03762v7#S4) · [PyTorch SDPA](https://docs.pytorch.org/docs/stable/generated/torch.nn.functional.scaled_dot_product_attention.html)

自回归生成每多一个 token，上面的小模型都会重算整段前缀。因果模型中，旧位置的表示不会因追加未来 token 而改变。KV Cache 在每一层存下这些位置先前算好的键和值，下一步只为新 token 计算投影，再读取缓存与新追加的键和值。每层普通多头注意力的缓存大小随前缀长度线性增长。单步注意力仍需遍历可见前缀，生成过程也仍需要按 token 推进。

## 参考资料

- 原论文包含编码器和解码器、缩放点积、多头注意力与位置编码的定义。[Vaswani 等人，Attention Is All You Need](https://arxiv.org/html/1706.03762v7)
- 对照官方接口可以检查张量布局、布尔掩码与高效实现的选项。[PyTorch SDPA](https://docs.pytorch.org/docs/stable/generated/torch.nn.functional.scaled_dot_product_attention.html)

回到[基础模型算法](/zh/collection/basic-model-algorithms/)可以从 CNN、RNN 和 LSTM 的手写例子重新对照这套计算。
