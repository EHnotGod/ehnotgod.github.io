---
title: "Transformer 专题"
publishDate: 2026-11-28
updatedDate: 2026-11-29
description: "从自注意力和 Seq2Seq 到 Transformer 编码器，使用 PyTorch 实现新闻标题分类。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

本文由原 Notebook 移植。实践代码使用 PyTorch，放在同一个 Python 文件或 Notebook 中按顺序运行。

在[《RNN 与 LSTM》](/zh/blog/basic-rnn/)一篇中我们学习了经典的循环神经网络RNN和其变体长短期记忆网络LSTM。循环神经网络是处理时序数据的主要模型，可以实现很多不同类型的深度学习任务，如：

1）**序列到类别任务**：输入是时序数据，输出是类别，如文本分类、情感分析任务等。

2）**同步的序列到序列任务**：输入是时序数据，输出是等长度的序列数据，如图1所示的序列标注任务。

![图1 序列标注任务](./images/notebook-fig-01.png)

*图1 序列标注任务*

3）**异步的序列到序列任务**：输入是序列数据，输出是不等长度的序列数据，如机器翻译、问答系统等。

然而循环神经网络是一个串行建模方式，即下一个时刻$t$的单元状态依赖于前$t-1$时刻的单元状态的输入，这种设计在实际应用时存在两个瓶颈问题：

1）**计算过程难以并行**，使得训练较大模型常用的并行计算技术无用武之地，无法充分发挥硬件的能力。

2）**当序列较长时，存在长程依赖的问题（梯度爆炸或梯度消失）**。理论上循环神经网络可以建立长时间间隔的状态之间的依赖关系，但由于存在长程依赖问题，对于序列前边重要的信息，在序列后续的计算过程中可能会丢失。如在阅读理解任务中，一篇文章最后段落的理解，可能依赖对于该文章开篇的典故的理解，这种与全局信息的关联，显然不是循环神经网络能够捕捉的。循环神经网络会随着扫描序列的进行，更关注当距离较近的环境信息，距离更远的信息会逐渐变弱。

2017年，Transformer模型在论文《[Attention is all you need](https://dl.acm.org/doi/10.5555/3295222.3295349)》中被提出，字面理解“您只需要一个Attention就可以解决所有问题”。Transformer最开始被应用于机器翻译任务上，取得了SOTA的效果，并推动机器翻译任务达到新的高度，这一切很大程度上要归功于一个非常核心的组件：自注意力模型（Self-Attention Model）。由于自注意力模型的引入，Transformer不仅摆脱了循环神经网络中串行计算的问题，同时能够在任意时刻，只关注输入序列中对当前计算最重要的信息（更全局化，而不是关注序列中临近的输入），从而缓解了循环神经网络在建模长时间间隔时时面临的长程依赖问题。

Transformer模型是一个具有里程碑意义的模型，它的提出催生了众多基于Transformer网络结构的模型，特别是在2018年预训练模型BERT的提出，其在多项NLP任务上均取得了突破性的进展。自此，不管是学术界，还是工业界均掀起了基于Transformer的预训练模型研究和应用的热潮，并且逐渐从NLP领域延伸到CV、语音等多项领域。例如ViT, DETR, TimeSformer分别在图像分类、检测和视频领域全面超过之前SOTA。各种基于Transformer结构的变体模型在模型结构、运行效率和不同领域模型应用等方面纷纷被提出，同时各个领域的多项任务指标更是不断被刷新，深度学习领域进入了一个新的时代。

本章内容主要分如下两个部分：

* **理论解读**：介绍Transformer两个核心组件自注意力模型和序列到序列模型（Sequence-to-Sequence，Seq2Seq）以及Transformer的完整结构。
* **动手实践**：使用Transformer的Encoder模块完成新闻分类的任务。

## 1. 自注意力模型

### 1.1 自注意力模型的实现原理

**自注意力模型**（Self-Attention Model）的设计思想来源于解决循环神经网络在解决长序列数据时遇到的问题：

1）如何计算更全局的信息依赖，而不局限于距离的远近？

2）如何使得计算可以并行化，而不是只能串行进行？

为了解决如上两个问题，自注意力模型采用**查询-键-值**（Query-Key-Value，QKV）的模式。对于输入序列$\mathbf X=[\mathbf{x}_1,...,\mathbf{x}_L]\in \mathbb{R}^{L\times D}$，每一个输入$\mathbf{x}_i$都有三个向量表示：查询向量$\mathbf{q}_i\in \mathbb{R}^{D_{k}}$、键向量$\mathbf{k}_i\in \mathbb{R}^{D_{k}}$和值向量$\mathbf{v}_i\in \mathbb{R}^{D_{v}}$。

其中$\mathbf{q}_i$和$\mathbf{k}_i$用来计算序列中其它输入对本输入的影响力，$\mathbf{v}_i$是本输入的向量表示，输入$\mathbf{x}_j$对输入$\mathbf{x}_i$的影响力使用 $\mathbf{q}_i\cdot \mathbf{k}_j$ 表示。影响力越大，说明处理输入$\mathbf{x}_i$的时候需要重点考虑输入$\mathbf{x}_j$的信息。这样模型在处理当前输入时，它的注意力可以在整个输入序列上不受约束的扫描，从而得到对处理当前内容最有帮助的信息。

基于上面朴素的想法，自注意力模型的网络结构如**图2**所示。

![图2 自注意力模型结构图](./images/notebook-fig-02.png)

*图2 自注意力模型结构图*

模型在处理输入$\mathbf{x}_i$时，先计算其查询向量与各位置的键向量的点积 $\mathbf{q}_i\cdot\mathbf{k}_j$，作为分数 $\alpha_{ij}$。用 Softmax 得到权重 $\hat\alpha_{ij}$，再对各位置的值向量 $\mathbf{v}_j$ 加权求和，得到输出向量 $\mathbf{z}_i$。

$$
\mathbf{z}_i=\sum_{j=1}^{L}\hat\alpha_{ij}\mathbf{v} _{j}
$$

### 1.2 自注意力模型的数学表达

假设输入序列为$\mathbf X = [\mathbf{x}_1,...,\mathbf{x}_L]\in \mathbb{R}^{L\times D}$，经过线性变换得到$\mathbf x_{i}$对应的查询向量$\mathbf q_{i}\in \mathbb{R}^{D_{k}}$、键向量$\mathbf k_{i}\in \mathbb{R}^{D_{k}}$和值向量$\mathbf v_{i}\in \mathbb{R}^{D_{v}}$。对于整个输入序列$\mathbf X$，线性变换的过程可以简写为

$$
\begin{aligned}
\qquad \mathbf Q=\mathbf X\mathbf W^{Q} \in \mathbb{R}^{L \times D_{k}}, \\
\qquad \mathbf K=\mathbf X\mathbf W^{K} \in \mathbb{R}^{L \times D_{k}}, \\
\qquad  \mathbf V=\mathbf X\mathbf W^{V} \in \mathbb{R}^{L \times D_{v}},
\end{aligned}
$$

其中$\mathbf W^{Q} \in \mathbb{R}^{D\times D_k}$，$\mathbf W^{K} \in \mathbb{R}^{D\times D_k}$，$\mathbf W^{V} \in \mathbb{R}^{D\times D_v}$是可学习的映射矩阵。默认情况下，可以设置映射后的$\mathbf Q、\mathbf K、\mathbf V$的特征向量维度相同，都为$D$。

**图3**展示了输入为两个向量序列$\mathbf{x}_1$和$\mathbf{x}_2$的自注意力的计算过程，需要执行如下步骤：

![图3 自注意力计算示意](./images/notebook-fig-03.png)

*图3 自注意力计算示意*

1）两个输入向量$\mathbf{x}_1$和$\mathbf{x}_2$经过线性变换，分别获得它们在查询向量$\mathbf Q$、键向量$\mathbf K$和值向量$\mathbf V$。

2）使用点积计算，先得出$\mathbf q_1$在$\mathbf k_1$和$\mathbf k_2$的分数$\alpha_{11}$和$\alpha_{12}$；再将分数缩放并使用Softmax进行归一化，获得$\mathbf x_1$的自注意力分布分数 $\hat\alpha_{11}$和$\hat\alpha_{12}$；最后根据该位置的自注意力分布对$\mathbf v_1$和$\mathbf v_2$进行加权平均，获得最终$\mathbf x_1$位置的输出向量$\mathbf z_1$ 。

3）同理，可以获得$\mathbf{x}_2$的自注意力向量$\mathbf z_2$，即每个输入向量的位置均对应一个自注意力输出的编码向量$\mathbf z_i \in \mathbb{R}^{1 \times D_{v}}$。

为了加快计算效率，在实际应用时，可以使用矩阵计算的方式一次性计算出所有位置的自注意力输出向量，即

$$
\mathbf Z=\mathrm{attention}(\mathbf Q,\mathbf K,\mathbf V) =  \operatorname{softmax}\left(\frac{\mathbf Q\mathbf K^T}{\sqrt{D_k}}\right) \mathbf V
$$

其中 Softmax 沿每个查询对应的键维计算，$\mathbf Z \in \mathbb{R}^{L\times D_{v}}$。

在自注意力计算过程中，为了防止注意力分布具有较大的方差，导致Softmax的梯度比较小，不利于模型的收敛，在计算过程中除以了一个$\sqrt{D_k}$，可以有效降低方差，加速模型收敛。

## 2. 基于 Transformer 的 Seq2Seq 模型

### 2.1 Seq2Seq 模型的应用

**序列到序列模型**（Sequence-to-Sequence，Seq2Seq）的输入是一个序列，输出也是一个序列，这种模型在语音和语言领域的任务中非常常见，例如：

* 机器翻译：输入“Deep learning”，输出“深度学习”。
* 语音识别：输入“一段音频声波信号”，输出一段文字，如“深度学习”。
* 信息摘要：输入“一篇报道飞桨Wave Summit峰会的200字新闻稿”，输出“50字的峰会内容和活动盛况的概要”。
* 序列标注：输入“飞桨是很强大的深度学习框架”，输出带有文法标注的结果“名词、动词、形容词、名词”。
* 问答与对话：输入“中国的首都是哪个城市？”，输出“北京”。

![图4 常见的基于Seq2Seq模型实现的任务示意](./images/notebook-fig-04.png)

*图4 常见的基于Seq2Seq模型实现的任务示意*

除了上述应用外，很多输入是序列，输出是类别的自然语言领域的任务也可以转化成Seq2Seq的问题，如常见的情感分类任务，通过加提示词的方式，也可以转化成Seq2Seq的任务，如**图5**所示。

![图5 基于Seq2Seq模型实现情感分析任务示意](./images/notebook-fig-05.png)

*图5 基于Seq2Seq模型实现情感分析任务示意*

Seq2Seq模型的输入包括两部分数据：需要分类的评论语句“这个行李箱不够结实，用几次轮子就坏了”和人工加入的提示问题“这个评论是正向还是负向？”模型的输出是分类的标签“负向”。由此可见，一个典型的文本分类问题，可以通过加提示词的方式编程一对问答，转化成了序列到序列的任务。

### 2.2 编码器与解码器

如**图6**所示，Seq2Seq模型往往采用**编码器-解码器**（Encoder-Decoder）的结构设计，主要应用于异步的序列到序列的深度学习任务。其中编码器负责理解和抽象输入序列的信息，然后传递给解码器生成输出序列。解码器生成输出序列时需要两部分信息输入：一是编码器传递过来的抽象了全局输入的信息；二是解码器在上一个阶段的输出信息。

![图6 编码器-解码器结构](./images/notebook-fig-06.png)

*图6 编码器-解码器结构*

**图7**是基于编码器-解码器结构实现的机器翻译任务示意，模型的输入是“Deep learning”，编码器会先将这个输入计算成向量表示，解码器则会逐字逐句的生成输出：深度学习。在这个过程中，当解码器生成“度”时，它的输入既包含编码器传递过来的向量表示，又包含解码器上一阶段生成的输出“深”，依此类推。其中$<BOS>$是一个特殊的向量，表示解码器开始生成。

![图7 基于编码器-解码器的结构实现机器翻译任务示意](./images/notebook-fig-07.png)

*图7 基于编码器-解码器的结构实现机器翻译任务示意*

Seq2Seq模型使用完整的编码器-解码器结构完成模型构建，但编码器-解码器也经常单独使用。编码器常被用于语义提取任务，可以得到比Word2Vec模型更丰富的语义信息。**编码器和解码器都使用了上文介绍的自注意力模型，但解码器在设计上有两个特殊的点**：

1） **解码器使用Masked Self-Attention**。Masked Self-Attention与Self-Attention的主要区别在于：Masked Self-Attention只根据当前位置和之前的输入片段来计算影响力，而不是使用每个$\mathbf q_i$和所有输入片段的$\mathbf k_i$来计算影响力。也就是说，我们只能根据历史信息预测现在，而不能根据未来信息预测现在。如**图8**所示，第二个位置只能读取第一个位置和自身，而不会去计算与第三和第四个输入的影响力。在生成模型的场景，我们还不知道后面会生成哪些内容，只知道之前生成了哪些内容。

![图8 Masked Self-Attention网络结构](./images/notebook-fig-08.png)

*图8 Masked Self-Attention网络结构*

2）**解码器需要接收编码器传递过来的全局信息**。如果将编码器的全局信息传递到解码器呢？一个常用的设计是使用Cross Attention结构。如**图9**所示，将解码器本时刻的输入向量作为$\mathbf q_i$，按照自注意力的计算方法，$\mathbf q_i$分别与编码器中的$\mathbf k_i$和$\mathbf v_i$进行计算，从而实现将编码器生成的全局信息引入到解码器中。

![图9 Cross Attention网络结构](./images/notebook-fig-09.png)

*图9 Cross Attention网络结构*

至此，我们已经详细介绍了构成Transformer模型的两个重要模块：自注意力模型和Seq2Seq模型。接下来我们正式介绍Transformer模型。

> **说明：**
>
> 由于本案例使用Transformer编码器完成语义提取和分类，因此会详细展开编码器的理论和实现，更多关于解码器的内容，读者可以自行查找参考文献。

## 3. Transformer 模型
### 3.1 Transformer 网络结构

Transformer是一个基于多头自注意力的序列到序列的模型，网络结构如**图10**所示（图片来源于《[Attention is all you need](https://dl.acm.org/doi/10.5555/3295222.3295349)》）。

![图10 Transformer网络结构](./images/notebook-fig-10.png)

*图10 Transformer网络结构*

Transformer模型包括编码器和解码器两部分，都是层次堆叠式的结构，不妨称之为Transformer Encoder Layer和Transformer Decoder Layer，这种多层的结构能够增强Transformer对语义特征的提取能力。如**图11**所示，假设编码器和解码器都为6层，将Transformer的核心部分进行展开，Transformer编码器的输出向量会分别输入至每层的Transformer Decoder Layer中，通过多头交叉注意力进行信息融合。

![图11 展开的Transformer结构](./images/notebook-fig-11.png)

*图11 展开的Transformer结构*

### 3.2 Transformer 编码器

Transformer是编码器-解码器的结构，但其中每一个模块的设计都值得深入研究，特别是自注意力机制的引入。**图12**是Transformer编码器的网络结构，从功能结构看，从下至上主要包括两部分：嵌入层和堆叠的编码层。嵌入层负责生成每个输入文本的字符级别的特征表示，编码层负责根据自注意机制生成特征编码向量。

![图12 Transformer编码器的模型结构](./images/notebook-fig-12.png)

*图12 Transformer编码器的模型结构*

#### （1）嵌入层

嵌入层会将输入的文本转换成对应的向量表示。如对于输入的文本“我爱机器学习”，先将文本切分成 token，再，获得每个词对应的特征向量$\mathbf{x}_1、\mathbf{x}_2、\mathbf{x}_3、\mathbf{x}_4$和位置向量$\mathbf{p}_1、\mathbf{p}_2、\mathbf{p}_3、\mathbf{p}_4$，再将二者按照位置叠加，得到每个字符级别的特征表示。

Transformer编码器使用自注意力机制处理数据，虽然能够大幅度加强模型的并行计算能力，但是其忽略了文本序列中token之间的位置关系，从而导致建模的过程中出现偏差。因此需要使用位置编码（Position Embedding）进行校正，标记输入的文本序列中每个token的位置，这个信息对于理解语言是很关键的。

Transformer使用三角函数（正弦或者余弦）来编码位置信息。假设位置编码的维度为$D$，则每一维的值的计算公式为

$$
\begin{aligned}
PE(pos,2i) =\sin\left(\frac{t}{10000^{{2i/D}}}\right), \\
PE(pos,2i+1) =\cos\left(\frac{t}{10000^{{2i/D}}}\right),
\end{aligned}
$$

其中$t$是指当前词在句子中的位置，$0 \leqslant i < \frac{D}{2}$是这里的位置编码频率索引（以偶数维度数 $D$ 为例）。在偶数维，使用正弦编码；在奇数维，使用余弦编码。

#### （2）编码层

Transformer编码器由N个编码层堆叠而成，嵌入层输出的字符级别的特征表示首先被传入第一层的Encoder Layer，经过自注意计算后，得到向量序列$[\mathbf o_1, \mathbf o_2,\mathbf o_3,\mathbf o_4]$。这个输出作为下一层 Encoder Layer 的输入，每层的Encoder Layer的计算逻辑是相同的，依此类推，最后一层的输出被视为Transformer Encoder输出的特征编码向量。

每个编码层包含四个模块：多头注意力层（Multi-Head Attention）、加与规范层（Add&Norm）、前馈层（Feed Forward）和加与规范层（Add&Norm）。其中多头注意力层的核心计算逻辑是自注意力机制，下面我们分别介绍。

* **多头注意力层**

**多头自注意力**（Multi-Head Self-Attention，MHSA）的本质是多组自注意力计算的组合，每组注意力计算被称为一个"头"，不同组注意力的计算是相互独立的。

**图13**是多头自注意力计算示意图，是一个$H$头自注意力的计算。首先输入序列$\mathbf X\in \mathbb{R}^{ L\times D}$被映射到了不同的$\mathbf{Q}$、$\mathbf{K}$、$\mathbf{V}$向量空间，然后根据头数$H$将Q、K、V向量沿着最后一维等分为H份，然后在每一份$\mathbf{Q}$、$\mathbf{K}$、$\mathbf{V}$子空间中分别执行自注意力计算得到$[head_1,…,head_H]$，最后将输出结果进行拼接，作为最终的输出向量$\mathbf Z$。

![图13 多头注意力计算示意图](./images/notebook-fig-13.png)

*图13 多头注意力计算示意图*

多头注意力的计算方法可以分如下三个步骤：

**（1）获取QKV向量**：假设输入序列为$\mathbf X = [\mathbf{x}_1,...,\mathbf{x}_L]\in \mathbb{R}^{L \times D}$，经过线性变换得到$\mathbf x_{i}$对应的查询向量$\mathbf q_{i}\in \mathbb{R}^{D}$、键向量$\mathbf k_{i}\in \mathbb{R}^{D}$和值向量$\mathbf v_{i}\in \mathbb{R}^{D}$。对于整个输入序列$\mathbf X$，线性变换的过程可以简写为

$$
\begin{aligned}
\qquad \mathbf Q=\mathbf X\mathbf W^{Q} \in \mathbb{R}^{L \times D}, \\
\qquad \mathbf K=\mathbf X\mathbf W^{K} \in \mathbb{R}^{L \times D}, \\
\qquad \mathbf V=\mathbf X\mathbf W^{V} \in \mathbb{R}^{L \times D},
\end{aligned}
$$

其中$\mathbf W^{Q} \in \mathbb{R}^{D\times D}$，$\mathbf W^{K} \in \mathbb{R}^{D\times D}$，$\mathbf W^{V} \in \mathbb{R}^{D\times D}$是可学习的映射矩阵。

接下来，可以沿着Q、K、V向量的最后一维度，按照头的数量平均拆分成H份，获得用于多头计算的$\{Q_i \in \mathbb{R}^{L \times D_h}, K_i \in \mathbb{R}^{L \times D_h}, V_i\in \mathbb{R}^{L \times D_h}| i=1,2,..., H\}$向量，其中$D_h = \frac{D}{H}$。接下来，需要根据每个头的QKV向量进行自注意力计算。

**（2）自注意力计算**：分别计算每个头的自注意力，以第$j$个头$head_{j}$为例，公式为
$$
head_{j}= \mathrm{attention}(\mathbf Q_j,\mathbf K_j,\mathbf V_j) \in \mathbb{R}^{L\times D_h},
$$

**（3）多头结果融合**：将多个头计算的自注意力结果进行融合，得到最终得输出向量$\mathbf Z$。

$$
\mathbf Z=\mathrm{MultiHeadAttention}(\mathbf X)
\triangleq
(head_{1} \oplus head_{2} \oplus...\oplus head_{H})\mathbf W
$$

其中 $\oplus$ 表示沿着向量的最后一维进行拼接。这里的 $H D_h=D$，再乘输出投影矩阵 $\mathbf W\in\mathbb{R}^{D\times D}$，将各个头的信息混合到同一个输出向量中。

* **加与规范层**

如图13所示，每个的Transformer Encoder Layer包含2个加与规范层（Add&Norm），其作用是通过加入残差连接和层规范化两个组件，使得网络训练更加稳定，收敛性更好。

这里以第1个加与规范层为例，假设多头自注意力的输入和输出分别为$\boldsymbol{X}\in \mathbb{R}^{L \times D}$和$\boldsymbol{Z} \in \mathbb{R}^{L \times D}$，那么加与规范层可以表示为

$$
\boldsymbol{L} = \text{LayerNorm}(\boldsymbol{X} + \boldsymbol{Z})
$$

其中$\boldsymbol{L} \in \mathbb{R}^{L \times D}$，LayerNorm表示层规范化。接下来，向量$\boldsymbol{L}$将经过前馈层和第2个加与规范层的计算，获得本层Transformer Encoder的输出向量$\boldsymbol{O}\in \mathbb{R}^{L \times D}$。

由于Feed Forward层比较简单，接下来不再赘述。

## 4. 用 Transformer 编码器对新闻标题分类

文本分类是自然语言处理最基础的任务之一，其目的是让计算机具备对文本数据进行自动分类的能力，在新闻资讯分类、资源类别梳理、垃圾邮件识别、用户评论情感分类等场景广泛应用。

本实践将会基于Transformer编码器对THUCNews数据集标题进行文本分类。

### 4.1 数据处理

#### 1）数据集介绍

THUCNews数据集是根据新浪新闻RSS订阅频道2005~2011年间的历史数据筛选过滤生成，包含74万篇新闻文档，均为UTF-8纯文本格式，包含14个分类类别：财经、彩票、房产、股票、家居、教育、科技、社会、时尚、时政、体育、星座、游戏、娱乐。

THUCNews数据集较大，本实验使用的数据集是从原数据集中按照一定的比例提取的新闻标题数据，并进行了相应的格式处理，包含如下文件：

* **训练集 train.txt**：包含约27.1w条训练样本，包括新闻标题内容、所属类别，如 **图14**所示。

* **验证集 dev.txt**：包含约 3.4 万条验证样本，格式与训练集相同。

* **测试集 test.txt**：包含约3.4w条测试样本，格式与训练集相同。

* **词表 vocab.txt**：本实验默认使用BERT提供的中文词表。

* **标签词表 label.txt 或 dict.txt**：THUCNews数据集共计14个新闻类别，将这些类别汇总在此表中。

![图14 训练集文件示例](./images/notebook-fig-14.png)

*图14 训练集文件示例*

#### 2）数据加载

将标题数据和词表放在脚本运行目录下的 `dataset/` 中。`train.txt`、`dev.txt` 和 `test.txt` 每行的格式都是「类别、制表符、标题」，两个词表每行一个条目。只有原始 THUCNews 文档时，需要先提取标题并划分三份数据。[THUCNews 数据来源](https://github.com/thunlp/THUCTC)

如果当前目录没有 `dataset/`，代码会用内置的两类标题小样例跑通流程，并将权重单独存为 `demo_best.pt`。这组样例的结果仅用于检查代码。

```python
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F
from torch.nn.utils.rnn import pad_sequence
from torch.utils.data import DataLoader, Dataset

torch.manual_seed(7)
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")


def load_dataset(data_path):
    samples = []
    with data_path.open(encoding="utf-8-sig") as stream:
        for line in stream:
            if line.strip():
                label, text = line.rstrip("\r\n").split("\t", maxsplit=1)
                samples.append((text.strip(), label.strip()))
    return samples


def load_dict(vocab_path):
    words = vocab_path.read_text(encoding="utf-8-sig").splitlines()
    return {word: index for index, word in enumerate(dict.fromkeys(words))}


path = Path("dataset")
demo = not path.exists()

if demo:
    # 没有配套文件时，用几条示意标题跑通流程。
    train_data = [
        ("球队加时绝杀", "体育"),
        ("联赛决赛开打", "体育"),
        ("足球队晋级决赛", "体育"),
        ("联赛球队公布阵容", "体育"),
        ("芯片发布新架构", "科技"),
        ("手机新增芯片功能", "科技"),
        ("卫星完成测试", "科技"),
        ("手机搭载新芯片", "科技"),
    ]
    dev_data = [("球队闯入决赛", "体育"), ("手机芯片开始测试", "科技")]
    test_data = [("联赛球队晋级", "体育"), ("芯片公布新功能", "科技")]
    characters = sorted({character for text, _ in train_data for character in text})
    word2id_dict = {word: index for index, word in enumerate(["[PAD]", "[UNK]", *characters])}
    label2id_dict = {"体育": 0, "科技": 1}
else:
    train_data = load_dataset(path / "train.txt")
    dev_data = load_dataset(path / "dev.txt")
    test_data = load_dataset(path / "test.txt")
    word2id_dict = load_dict(path / "vocab.txt")
    label_path = path / "label.txt"
    label2id_dict = load_dict(label_path if label_path.is_file() else path / "dict.txt")

padding_idx = word2id_dict["[PAD]"]
```

#### 3）构造Dataset类

构造Dataset类进行数据迭代。在迭代数据时，Dataset类可以将文本数据转换为对应的ID，代码实现如下。

```python
class THUCNewsDataset(Dataset):
    def __init__(self, data, word2id_dict, label2id_dict):
        self.data = data
        self.word2id_dict = word2id_dict
        self.label2id_dict = label2id_dict
        self.unknown_idx = word2id_dict["[UNK]"]

    def __getitem__(self, idx):
        text, label = self.data[idx]
        input_ids = [self.word2id_dict.get(character, self.unknown_idx) for character in text]
        # 空标题至少保留一个有效 token，避免整条序列都被掩码。
        return input_ids or [self.unknown_idx], self.label2id_dict[label]

    def __len__(self):
        return len(self.data)


train_set = THUCNewsDataset(train_data, word2id_dict, label2id_dict)
dev_set = THUCNewsDataset(dev_data, word2id_dict, label2id_dict)
test_set = THUCNewsDataset(test_data, word2id_dict, label2id_dict)
```

#### 4）构建Dataloader

构建DataLoader的目的是组装成小批量的数据。在组装小批量的数据之前，首先需要将文本数据转为ID表示，然后把数据用[PAD]进行填充对齐。先将每条序列截断到 512 个 token，再按词表中的 `[PAD]` ID 对齐到该批最长的序列。代码实现如下。

```python
position_size = 512


def collate_fn(batch_data):
    input_ids, labels = zip(*batch_data)
    # 先截断，再补到该批次内截断后的最大长度。
    truncated = [torch.tensor(ids[:position_size], dtype=torch.long) for ids in input_ids]
    padded = pad_sequence(truncated, batch_first=True, padding_value=padding_idx)
    return padded, torch.tensor(labels, dtype=torch.long)


batch_size = 32
train_loader = DataLoader(train_set, batch_size=batch_size, collate_fn=collate_fn, shuffle=True)
dev_loader = DataLoader(dev_set, batch_size=batch_size, collate_fn=collate_fn)
test_loader = DataLoader(test_set, batch_size=batch_size, collate_fn=collate_fn)

input_ids, labels = next(iter(test_loader))
print(input_ids.shape, labels.shape)
```

### 4.2 模型构建

#### 1）构建嵌入层，包括token编码和位置编码。

* **token编码**

token编码可以使用`torch.nn.Embedding` API实现。

> *class* torch.nn.Embedding(num_embeddings, embedding_dim, padding_idx=None)

关键参数含义如下：
* vocab_size: 词表中的单词数量。
* emb_size: 词向量的维度。
* padding_idx: 填充位置的 ID。代码将该行初始化为零，训练时 embedding 层不更新该行。

在Embedding矩阵初始化时使用均值为0，标准差为$\frac{1}{\sqrt{emb\_size}}$的正态分布，在获取向量时，向量将乘以$\sqrt{emb\_size}$，代码实现如下。

```python
class WordEmbedding(nn.Module):
    def __init__(self, vocab_size, emb_size, padding_idx=0):
        super().__init__()
        self.emb_size = emb_size
        self.word_embedding = nn.Embedding(vocab_size, emb_size, padding_idx=padding_idx)
        # 使用随机正态（高斯）分布初始化 embedding。
        nn.init.normal_(self.word_embedding.weight, mean=0.0, std=emb_size ** -0.5)
        with torch.no_grad():
            self.word_embedding.weight[padding_idx].zero_()

    def forward(self, word):
        return self.emb_size ** 0.5 * self.word_embedding(word)
```

* **位置编码**

位置编码同样可以基于nn.Embedding API实现，但不同的是位置编码的 Embedding矩阵数值并不是随机初始化，而是通过三角函数提前计算。代码实现如下。

```python
def get_sinusoid_encoding(position_size, hidden_size):
    positions = torch.arange(position_size, dtype=torch.float32).unsqueeze(1)
    dimensions = torch.arange(0, hidden_size, 2, dtype=torch.float32)
    angles = positions / (10000 ** (dimensions / hidden_size))
    encoding = torch.empty(position_size, hidden_size)
    # 偶数维用正弦，奇数维用余弦。
    encoding[:, 0::2] = angles.sin()
    encoding[:, 1::2] = angles[:, :hidden_size // 2].cos()
    return encoding


class PositionalEmbedding(nn.Module):
    def __init__(self, max_length, emb_size):
        super().__init__()
        weights = get_sinusoid_encoding(max_length, emb_size)
        self.pos_encoder = nn.Embedding.from_pretrained(weights, freeze=True)

    def forward(self, pos):
        return self.pos_encoder(pos)
```

* **嵌入层汇总**

将token编码和位置编码相加，这里将融合后的向量进行了层归一化和Dropout操作，代码实现如下。

```python
class TransformerEmbedding(nn.Module):
    def __init__(self, vocab_size, hidden_size, hidden_dropout, position_size, padding_idx):
        super().__init__()
        self.word_embeddings = WordEmbedding(vocab_size, hidden_size, padding_idx)
        self.position_embeddings = PositionalEmbedding(position_size, hidden_size)
        self.layer_norm = nn.LayerNorm(hidden_size)
        self.dropout = nn.Dropout(hidden_dropout)

    def forward(self, input_ids, position_ids=None):
        if position_ids is None:
            position_ids = torch.arange(input_ids.size(1), device=input_ids.device)
        embeddings = self.word_embeddings(input_ids) + self.position_embeddings(position_ids)
        return self.dropout(self.layer_norm(embeddings))
```

### 4.3 Transformer 编码器构建

使用 PyTorch 的 `TransformerEncoder` API和`TransformerEncoderLayer` API构建Transformer编码器。

> *class* torch.nn.TransformerEncoder(encoder_layer, num_layers, norm=None, enable_nested_tensor=True)

关键参数如下：

* encoder_layer：TransformerEncoderLayer的一个实例，作为Transformer编码器的第一层，其他层将根据它的配置进行构建。
* num_layers：TransformerEncoderLayer层的叠加数量。

> *class* torch.nn.TransformerEncoderLayer(d_model, nhead, dim_feedforward, dropout=0.1, activation='relu', batch_first=False, norm_first=False)

关键参数如下：

* d_model: 输入输出的维度。
* nhead: 多头自注意力中“头”的数量。
* dim_feedforward: 前馈神经网络中隐藏层的大小。

可通过如下方式创建 Transformer 编码器。

```python
from torch.nn import TransformerEncoderLayer, TransformerEncoder

hidden_size = 768
heads_num = 12
intermediate_size = 3072

encoder_layer = TransformerEncoderLayer(hidden_size, heads_num, intermediate_size, batch_first=True)
encoder = TransformerEncoder(encoder_layer, 1)
```

下面基于TransformerEncoder创建文本分类模型，在文本分类时，使用最后一层的Transformer Encoder的输出的有效 token 向量均值作为语句向量。`src_key_padding_mask` 告诉编码器哪些位置是填充，求平均时也要排除这些位置。具体代码实现如下。

```python
class ModelClassification(nn.Module):
    def __init__(
        self, num_classes, vocab_size, hidden_size=768, heads_num=12,
        intermediate_size=3072, num_layers=1, padding_idx=0,
        hidden_dropout=0.1, position_size=512,
    ):
        super().__init__()
        self.padding_idx = padding_idx
        self.embedding = TransformerEmbedding(
            vocab_size, hidden_size, hidden_dropout, position_size, padding_idx
        )
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=hidden_size, nhead=heads_num, dim_feedforward=intermediate_size,
            dropout=hidden_dropout, batch_first=True,
        )
        self.encoder = nn.TransformerEncoder(encoder_layer, num_layers, enable_nested_tensor=False)
        self.classifier = nn.Linear(hidden_size, num_classes)

    def forward(self, input_ids, position_ids=None):
        # True 表示该位置是 [PAD]，其他位置不能对它计算注意力。
        padding_mask = input_ids.eq(self.padding_idx)
        embeddings = self.embedding(input_ids, position_ids)
        sequence_output = self.encoder(embeddings, src_key_padding_mask=padding_mask)

        # 只对真实 token 的向量取平均。
        valid_lengths = (~padding_mask).sum(dim=1, keepdim=True)
        sequence_output = sequence_output.masked_fill(padding_mask.unsqueeze(-1), 0)
        pooled_output = sequence_output.sum(dim=1) / valid_lengths
        return self.classifier(pooled_output)
```

### 4.4 训练配置

定义模型训练的参数，实例化模型、优化器、损失函数等训练要素。代码实现如下。

```python
hidden_size, heads_num, intermediate_size = (32, 4, 64) if demo else (768, 12, 3072)
num_layers = 1
hidden_dropout = 0.1
epochs = 8 if demo else 3
learning_rate = 5e-3 if demo else 5e-5

model = ModelClassification(
    num_classes=len(label2id_dict), vocab_size=len(word2id_dict),
    hidden_size=hidden_size, heads_num=heads_num, intermediate_size=intermediate_size,
    num_layers=num_layers, padding_idx=padding_idx, hidden_dropout=hidden_dropout,
    position_size=position_size,
).to(device)
optimizer = torch.optim.AdamW(model.parameters(), lr=learning_rate, weight_decay=0.0)

checkpoint_dir = Path("checkpoints")
checkpoint_dir.mkdir(exist_ok=True)
checkpoint_path = checkpoint_dir / ("demo_best.pt" if demo else "best.pt")
```

### 4.5 模型训练

训练时使用交叉熵损失。代码每 200 步及每轮结束时打印训练日志，每 2,000 步及每轮结束时计算验证集准确率，并保存验证准确率最高的模型。完整数据训练 3 轮，小样例训练 8 轮。

```python
@torch.no_grad()
def evaluate(data_loader):
    model.eval()
    correct, total = 0, 0
    for batch_texts, batch_labels in data_loader:
        predicted = model(batch_texts.to(device)).argmax(dim=-1).cpu()
        correct += (predicted == batch_labels).sum().item()
        total += batch_labels.numel()
    return correct / total


def train(data_loader):
    global_step = 0
    best_score = -1.0
    for epoch in range(epochs):
        model.train()
        for step, (batch_texts, batch_labels) in enumerate(data_loader, start=1):
            optimizer.zero_grad()
            logits = model(batch_texts.to(device))
            loss = F.cross_entropy(logits, batch_labels.to(device))
            loss.backward()
            optimizer.step()
            global_step += 1

            if global_step % 200 == 0 or step == len(data_loader):
                print(f"Epoch: {epoch + 1}/{epochs} - step: {global_step} - loss: {loss.item():.4f}")

            # 每 2000 步以及每一轮结束时评估，确保短训练也会保存模型。
            if global_step % 2000 == 0 or step == len(data_loader):
                dev_score = evaluate(dev_loader)
                print(f"Validation accuracy: {dev_score:.4f}")
                if dev_score > best_score:
                    torch.save(model.state_dict(), checkpoint_path)
                    best_score = dev_score
                model.train()


train(train_loader)
```

### 4.6 模型测试

加载使用训练过程中表现最好的模型，观察模型在测试集上的准确率。代码实现如下：

```python
state_dict = torch.load(checkpoint_path, map_location=device, weights_only=True)
model.load_state_dict(state_dict)
accuracy = evaluate(test_loader)
print(f"Test accuracy: {accuracy:.4f}")
```

原 Notebook 的 Paddle 版本记录了约 88.6% 的测试集准确率。这里的 PyTorch 版本使用独立训练的权重，运行时打印的分数以当前数据和训练结果为准。
