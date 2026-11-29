---
title: "中文情感分析（双向 LSTM）"
publishDate: 2026-11-29
description: "用 PyTorch 和双向 LSTM 对 ChnSentiCorp 中文评论做情感分类，涵盖结巴分词、词表构建、变长批次、训练、评估和预测。"
category: technical
tags:
  - 基础模型算法
  - 深度学习底层
language: zh
---

本文由原 Notebook 移植，保留原有的例子和配图。代码在同一个 Python 文件或 Notebook 中按顺序运行，依赖 PyTorch 和 jieba。

自然语言情感分析是日常生活中最常用的自然语言处理任务，本节主要介绍情感分析典型模型，以及如何使用 PyTorch完成情感分析任务。

## 一、自然语言情感分析

人类自然语言具有高度的复杂性，相同的对话在不同的情景，不同的情感，不同的人演绎，表达的效果往往也会迥然不同。例如"你真的太瘦了"，当你聊天的对象是一位身材苗条的人，这是一句赞美的话；当你聊天的对象是一位肥胖的人时，这就变成了一句嘲讽。感兴趣的读者可以看一段来自肥伦秀的[视频片段](https://www.bilibili.com/video/av40396494?from=search&seid=9852893210841347755)，继续感受下人类语言情感的复杂性。

从视频中的内容可以看出，人类自然语言不只具有复杂性，同时也蕴含着丰富的情感色彩：表达人的情绪（如悲伤、快乐）、表达人的心情（如倦怠、忧郁）、表达人的喜好（如喜欢、讨厌）、表达人的个性特征和表达人的立场等等。利用机器自动分析这些情感倾向，不但有助于帮助企业了解消费者对其产品的感受，为产品改进提供依据；同时还有助于企业分析商业伙伴们的态度，以便更好地进行商业决策。

简单的说，我们可以将情感分析（sentiment classification）任务定义为一个分类问题，即指定一个文本输入，机器通过对文本进行分析、处理、归纳和推理后自动输出结论，如**图1**所示。

![图1：情感分析任务](./images/notebook-fig-01.jpg)

*图1：情感分析任务*

通常情况下，人们把情感分析任务看成一个三分类问题，如 **图2** 所示：

![图2：情感分析任务](./images/notebook-fig-02.png)

*图2：情感分析任务*

- **正向：** 表示正面积极的情感，如高兴，幸福，惊喜，期待等。
- **负向：** 表示负面消极的情感，如难过，伤心，愤怒，惊恐等。
- **其他：** 其他类型的情感。

在情感分析任务中，研究人员除了分析句子的情感类型外，还细化到以句子中具体的“方面”为分析主体进行情感分析（aspect-level），如下：

> 这个薯片口味有点咸，太辣了，不过口感很脆。

关于薯片的口味方面是一个负向评价（咸，太辣），然而对于口感方面却是一个正向评价（很脆）。

> 我很喜欢夏威夷，就是这边的海鲜太贵了。

关于夏威夷是一个正向评价（喜欢），然而对于夏威夷的海鲜却是一个负向评价（价格太贵）。

### 1.1 使用深度神经网络完成情感分析任务

上一节课我们学习了通过把每个单词转换成向量的方式，可以完成单词语义计算任务。那么我们自然会联想到，是否可以把每个自然语言句子也转换成一个向量表示，并使用这个向量表示完成情感分析任务呢？

在日常工作中有一个非常简单粗暴的解决方式：就是先把一个句子中所有词的embedding进行加权平均，再用得到的平均embedding作为整个句子的向量表示。然而由于自然语言变幻莫测，我们在使用神经网络处理句子的时候，往往会遇到如下两类问题：

- **变长的句子：** 自然语言句子往往是变长的，不同的句子长度可能差别很大。然而大部分神经网络接受的输入都是张量，长度是固定的，那么如何让神经网络处理变长数据成为了一大挑战。

- **组合的语义：** 自然语言句子往往对结构非常敏感，有时稍微颠倒单词的顺序都可能改变这句话的意思，比如：

  >你等一下我做完作业就走。
  >
  >我等一下你做完工作就走。

  >我不爱吃你做的饭。
  >
  >你不爱吃我做的饭。

  >我瞅你咋地。
  >
  >你瞅我咋地。

因此，我们需要找到一个可以考虑词和词之间顺序（关系）的神经网络，用于更好地实现自然语言句子建模。

### 1.2 处理变长数据

在使用神经网络处理变长数据时，需要先设置一个全局变量max_seq_len，再对语料中的句子进行处理，将不同的句子组成mini-batch，用于神经网络学习和处理。

**1. 设置全局变量**

设定一个全局变量max_seq_len，用来控制神经网络最大可以处理文本的长度。我们可以先观察语料中句子的分布，再设置合理的max_seq_len值，以最高的性价比完成句子分类任务（如情感分类）。

**2. 对语料中的句子进行处理**

我们通常采用 **截断+填充** 的方式，对语料中的句子进行处理，将不同长度的句子组成mini-batch，以便让句子转换成一个张量给神经网络进行计算，如 **图 3** 所示。

![图3：变长数据处理](./images/notebook-fig-03.png)

*图3：变长数据处理*

* 对于长度超过max_seq_len的句子，通常会把这个句子进行截断，以便可以输入到一个张量中。句子截断是有技巧的，有时截取句子的前一部分会比后一部分好，有时则恰好相反。当然也存在其他的截断方式，有兴趣的读者可以翻阅一下相关资料，这里不做赘述。
  - **前向截断：** “晚饭， 真， 难， 以， 下， 咽”
  - **后向截断：**“今天， 的， 晚饭， 真， 难， 以”
* 对于句子长度不足max_seq_len的句子，我们一般会使用一个特殊的词语对这个句子进行填充，这个过程称为Padding。假设给定一个句子“我，爱，人工，智能”，max_seq_len=6，那么可能得到两种填充方式：
  - **前向填充：** “[pad]，[pad]，我，爱，人工，智能”
  - **后向填充：**“我，爱，人工，智能，[pad]，[pad]”

同样，不同的填充方式也对网络训练效果有一定影响。一般来说，后向填充是更常用的选择。

### 1.3 学习句子的语义

上一节课学习了如何学习每个单词的语义信息，从上面的举例中我们也会观察到，一个句子中词的顺序往往对这个句子的整体语义有重要的影响。因此，在刻画整个句子的语义信息过程中，不能撇开顺序信息。如果简单粗暴地把这个句子中所有词的向量做加和，会使得我们的模型无法区分句子的真实含义，例如：

>我不爱吃你做的饭。
>
>你不爱吃我做的饭。

一个有趣的想法，把一个自然语言句子看成一个序列，把自然语言的生成过程看成是一个序列生成的过程。例如对于句子“我，爱，人工，智能”，这句话的生成概率$\text{P}(\text{我，爱，人工，智能})$可以被表示为：

$$
\begin{aligned}
\text{P}(\text{我，爱，人工，智能})&=\text{P}(我|\text{<s>}) \times \text{P}(爱|\text{<s>，我}) \\
&\quad \times \text{P}(人工|\text{<s>，我，爱}) \times \text{P}(智能|\text{<s>，我，爱，人工}) \\
&\quad \times \text{P}(\text{</s>}|\text{<s>，我，爱，人工，智能})
\end{aligned}
$$

其中$\text{<s>}$和$\text{</s>}$是两个特殊的不可见符号，表示一个句子在逻辑上的开始和结束。

上面的公式把一个句子的生成过程建模成一个序列的决策过程，这就是香农在1950年左右提出的使用马尔可夫过程建模自然语言的思想。使用序列的视角看待和建模自然语言有一个明显的好处，那就是在对每个词建模的过程中，都有机会去学习这个词和之前生成的词之间的关系，并利用这种关系更好地处理自然语言。如 **图4** 所示，生成句子“我，爱，人工”后，“智能”在下一步生成的概率就变得很高了，因为“人工智能”经常同时出现。

![图4：自然语言生成过程示意图](./images/notebook-fig-04.png)

*图4：自然语言生成过程示意图*

通过考虑句子内部的序列关系，我们就可以清晰地区分“我不爱吃你做的菜”和“你不爱吃我做的菜”这两句话之间的联系与不同了。事实上，目前大多数成功的自然语言模型都建立在对句子的序列化建模上。下面让我们学习两个经典的序列化建模模型：循环神经网络（Recurrent Neural Network，RNN）和长短时记忆网络（Long Short-Term Memory，LSTM）。

## 二、循环神经网络RNN和长短时记忆网络LSTM

### 2.1 RNN和LSTM网络的设计思考

与读者熟悉的卷积神经网络（Convolutional Neural Networks, CNN）一样，各种形态的神经网络在设计之初，均有针对特定场景的奇思妙想。卷积神经网络的设计具备适合视觉任务“局部视野”特点，是因为视觉信息是局部有效的。例如在一张图片的1/4区域上有一只小猫，如果将图片3/4的内容遮挡，人类依然可以判断这是一只猫。

与此类似，RNN和LSTM的设计初衷是部分场景神经网络需要有“记忆”能力才能解决的任务。在自然语言处理任务中，往往一段文字中某个词的语义可能与前一段句子的语义相关，只有记住了上下文的神经网络才能很好的处理句子的语义关系。例如：
> 我一边吃着苹果，一边玩着苹果手机。

网络只有正确的记忆两个“苹果”的上下文“吃着”和“玩着…手机”，才能正确的识别两个苹果的语义，分别是水果和手机品牌。如果网络没有记忆功能，那么两个“苹果”只能归结到更高概率出现的语义上，得到一个相同的语义输出，这显然是不合理的。

如何设计神经网络的记忆功能呢？我们先了解下RNN网络是如何实现具备记忆功能的。RNN相当于将神经网络单元进行了横向连接，处理前一部分输入的RNN单元不仅有正常的模型输出，还会输出“记忆”传递到下一个RNN单元。而处于后一部分的RNN单元，不仅仅有来自于任务数据的输入，同时会接收从前一个RNN单元传递过来的记忆输入，这样就使得整个神经网络具备了“记忆”能力。

但是RNN网络只是初步实现了“记忆”功能，在此基础上科学家们又发明了一些RNN的变体，来加强网络的记忆能力。但RNN对“记忆”能力的设计是比较粗糙的，当网络处理的序列数据过长时，累积的内部信息就会越来越复杂，直到超过网络的承载能力，通俗的说“事无巨细的记录，总有一天大脑会崩溃”。为了解决这个问题，科学家巧妙的设计了一种记忆单元，称之为“长短时记忆网络（Long Short-Term Memory，LSTM）”。在每个处理单元内部，加入了输入门、输出门和遗忘门的设计，三者有明确的任务分工：

* 输入门：控制有多少输入信号会被融合；
* 遗忘门：控制有多少过去的记忆会被遗忘；
* 输出门：控制多少处理后的信息会被输出；

三者的作用与人类的记忆方式有异曲同工之处，即：

* 与当前任务无关的信息会直接过滤掉，如非常专注的开车时，人们几乎不注意沿途的风景；
* 过去记录的事情不一定都要永远记住，如令人伤心或者不重要的事，通常会很快被淡忘；
* 根据记忆和现实观察进行决策，如开车时会结合记忆中的路线和当前看到的路标，决策转弯或不做任何动作。

了解了这些关于网络设计的本质，下面进入实现方案的细节。

### 2.2 RNN网络结构

RNN是一个非常经典的面向序列的模型，可以对自然语言句子或是其它时序信号进行建模，网络结构如 **图5** 所示。

![图5：RNN网络结构](./images/notebook-fig-05.png)

*图5：RNN网络结构*

不同于其他常见的神经网络结构，循环神经网络的输入是一个序列信息。假设给定任意一句话$[x_0, x_1, ..., x_n]$，其中每个$x_i$都代表了一个词，如“我，爱，人工，智能”。循环神经网络从左到右逐词阅读这个句子，并不断调用一个相同的RNN Cell来处理时序信息。每阅读一个单词，循环神经网络会先将本次输入的单词通过embedding lookup转换为一个向量表示。再把这个单词的向量表示和这个模型内部记忆的向量$h$融合起来，形成一个更新的记忆。最后将这个融合后的表示输出出来，作为它当前阅读到的所有内容的语义表示。当循环神经网络阅读过整个句子之后，我们就可以认为它的最后一个输出状态表示了整个句子的语义信息。

听上去很复杂，下面我们以一个简单地例子来说明，假设输入的句子为：

> “我，爱，人工，智能”

循环神经网络开始从左到右阅读这个句子，在未经过任何阅读之前，循环神经网络中的记忆向量是空白的。其处理逻辑如下：
1. 网络阅读单词“我”，并把单词“我”的向量表示和空白记忆相融合，输出一个向量$h_1$，用于表示“空白+我”的语义。
1. 网络开始阅读单词“爱”，这时循环神经网络内部存在“空白+我”的记忆。循环神经网络会将“空白+我”和“爱”的向量表示相融合，并输出“空白+我+爱”的向量表示$h_2$，用于表示“我爱”这个短语的语义信息。
1. 网络开始阅读单词“人工”，同样经过融合之后，输出“空白+我+爱+人工”的向量表示$h_3$，用于表示“空白+我+爱+人工”语义信息。
1. 最终在网络阅读了“智能”单词后，便可以输出“我爱人工智能”这一句子的整体语义信息。

> **说明：**
>
> 在实现当前输入$x_t$和已有记忆$h_{t-1}$融合的时候，循环神经网络采用相加并通过一个激活函数tanh的方式实现：
>
> $h_t = tanh(WX_{t}+VH_{t-1}+b)$
>
> tanh函数是一个值域为（-1,1）的函数，其作用是长期维持内部记忆在一个固定的数值范围内，防止因多次迭代更新导致数值爆炸。同时tanh的导数是一个平滑的函数，会让神经网络的训练变得更加简单。

### 2.3 LSTM网络结构

上述方法听上去很有效（事实上在有些任务上效果还不错），但是存在一个明显的缺陷，就是当阅读很长的序列时，网络内部的信息会变得越来越复杂，甚至会超过网络的记忆能力，使得最终的输出信息变得混乱无用。长短时记忆网络（Long Short-Term Memory，LSTM）内部的复杂结构正是为处理这类问题而设计的，其网络结构如 **图6** 所示。

![图6：LSTM网络结构](./images/notebook-fig-06.png)

*图6：LSTM网络结构*

长短时记忆网络的结构和循环神经网络非常类似，都是通过不断调用同一个cell来逐次处理时序信息。每阅读一个新单词$x_t$，就会输出一个新的输出信号$h_t$，用来表示当前阅读到所有内容的整体向量表示。不过二者又有一个明显区别，长短时记忆网络在不同cell之间传递的是两个记忆信息，而不像循环神经网络一样只有一个记忆信息，此外长短时记忆网络的内部结构也更加复杂，如 **图7** 所示。

![图7：LSTM网络内部结构示意图](./images/notebook-fig-07.png)

*图7：LSTM网络内部结构示意图*

区别于循环神经网络RNN，长短时记忆网络最大的特点是在更新内部记忆时，引入了遗忘机制。即容许网络忘记过去阅读过程中看到的一些无关紧要的信息，只保留有用的历史信息。通过这种方式延长了记忆长度。举个例子：

> 我觉得这家餐馆的菜品很不错，烤鸭非常正宗，包子也不错，酱牛肉很有嚼劲。但是服务员态度太恶劣了，我们在门口等了50分钟都没有能成功进去，好不容易进去了，桌子也半天没人打扫。整个环境非常吵闹，我的孩子都被吓哭了，我下次不会带朋友来。

当我们阅读上面这段话的时候，可能会记住一些关键词，如烤鸭好吃、牛肉有嚼劲、环境吵等，但也会忽略一些不重要的内容，如“我觉得”、“好不容易”等，长短时记忆网络正是受这个启发而设计的。

长短时记忆网络的Cell有三个输入：

- 这个网络新看到的输入信号，如下一个单词，记为$x_{t}$， 其中$x_{t}$是一个向量，$t$代表了当前时刻。
- 这个网络在上一步的输出信号，记为$h_{t-1}$，这是一个向量，维度同$x_{t}$相同。
- 这个网络在上一步的记忆信号，记为$c_{t-1}$，这是一个向量，维度同$x_{t}$相同。

得到这两个信号之后，长短时记忆网络没有立即去融合这两个向量，而是计算了权重。

- 输入门：$i_{t}=\sigma(W_{i}X_{t}+V_{i}H_{t-1}+b_i)$，控制有多少输入信号会被融合。
- 遗忘门：$f_{t}=\sigma(W_{f}X_{t}+V_{f}H_{t-1}+b_f)$，控制有多少过去的记忆会被遗忘。
- 输出门：$o_{t}=\sigma(W_{o}X_{t}+V_{o}H_{t-1}+b_o)$，控制最终输出多少融合了记忆的信息。
- 单元状态：$g_{t}=tanh(W_{g}X_{t}+V_{g}H_{t-1}+b_g)$，输入信号和过去的输入信号做一个信息融合。

其中$\sigma$表示的是sigmoid激活函数，tanh表示的是双曲正切激活函数。

通过学习这些门的权重设置，长短时记忆网络可以根据当前的输入信号和记忆信息，有选择性地忽略或者强化当前的记忆或是输入信号，帮助网络更好地学习长句子的语义信息：

- 记忆信号：$c_{t} = f_{t} \cdot c_{t-1} + i_{t} \cdot g_{t}$

- 输出信号：$h_{t} = o_{t} \cdot tanh(c_{t})$

> **说明：**
>
> 事实上，长短时记忆网络之所以能更好地对长文本进行建模，还存在另外一套更加严谨的计算和证明，有兴趣的读者可以翻阅一下引文中的参考资料进行详细研究。

### 2.4 使用LSTM完成情感分析任务

借助长短时记忆网络，我们可以非常轻松地完成情感分析任务。如 **图8** 所示。对于每个句子，我们首先通过截断和填充的方式，把这些句子变成固定长度的向量。然后，利用长短时记忆网络，从左到右开始阅读每个句子。在完成阅读之后，我们使用长短时记忆网络的最后一个输出记忆，作为整个句子的语义信息，并直接把这个向量作为输入，送入一个分类层进行分类，从而完成对情感分析问题的神经网络建模。

![图8：LSTM完成情感分析任务流程](./images/notebook-fig-08.png)

*图8：LSTM完成情感分析任务流程*

## 三、使用 PyTorch 实现基于 LSTM 的情感分析模型

接下来让我们看看如何使用 PyTorch 实现一个基于长短时记忆网络的情感分析模型。在 PyTorch 中，不同深度学习模型的训练过程基本一致，流程如下：

1. **数据处理**：选择需要使用的数据，并做好必要的预处理工作。

2. **网络定义**：使用 PyTorch 定义好网络结构，包括输入层，中间层，输出层，损失函数和优化算法。

3. **模型训练**：将准备好的训练集数据送入神经网络进行学习，并观察学习的过程是否正常，如损失函数值是否在降低，也可以打印一些中间步骤的结果出来等。

4. **模型评估**：使用有标签的验证集评估训练好的神经网络。
5. **模型预测**：取出一条文本数据，放入模型后进行预测，观察预测的情感倾向值。

在数据处理前，先导入 PyTorch 和下文用到的分词、数据读取工具。

```python
import csv
import json
from collections import defaultdict
from pathlib import Path
from urllib.request import urlretrieve
from zipfile import ZipFile

import jieba
import torch
from torch import nn
from torch.nn import functional as F
from torch.nn.utils.rnn import pack_padded_sequence, pad_sequence
from torch.utils.data import DataLoader

torch.manual_seed(0)
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
```

### 3.1 数据处理

![图9：数据处理流程](./images/notebook-fig-09.png)

*图9：数据处理流程*

上图显示的是数据处理的流程，首先是输入文本，根据输入的文本数据进行分词，分词完以后构造词表，然后根据词表把分词后的文本映射成id的形式，然后再组装成batch形式的数据。

1. **分词**：使用结巴分词工具，把句子切分成单词的形式。

2. **构造词表**：将单词形式的句子，统计频率，按照频率取topK个单词，作为词表，剩下的低频单词舍弃，并给每个单词编一个号。

3. **转换成id**：主要是利用构造的词汇表，对分好词的数据映射成相应的id的形式。

4. **组装batch**：组装成一个batch数据（多条数据堆叠在一起），但是每个句子有长有短，对于较短的句子，我们需要补0对齐。

#### 3.1.1 加载数据集

首先，需要下载语料用于模型训练和评估效果。我们使用的是 ChnSentiCorp 中文评论数据，包含酒店和商品等方面的用户评论。训练集有 9600 条，验证集和测试集各有 1200 条。训练集和验证集中的每条数据都带有正向或负向情感标签。测试集不提供情感标签，后面将用验证集计算准确率。

```python
URL = "https://bj.bcebos.com/paddlenlp/datasets/ChnSentiCorp.zip"
data_dir = Path("ChnSentiCorp")
members = [f"ChnSentiCorp/{split}.tsv" for split in ("train", "dev", "test")]

# 如果数据集不存在，就下载数据集并解压
if not all((data_dir / Path(name).name).is_file() for name in members):
    archive = Path("ChnSentiCorp.zip")
    if not archive.is_file():
        temporary = archive.with_suffix(".zip.part")
        urlretrieve(URL, temporary)
        temporary.replace(archive)
    with ZipFile(archive) as source:
        for name in members:
            source.extract(name)
```

```python
def read(split="train"):
    path = data_dir / f"{split}.tsv"
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream, delimiter="\t", quoting=csv.QUOTE_NONE)
        for row in rows:
            yield {
                "text": row["text_a"],
                "label": row.get("label", ""),
                "qid": row.get("qid", ""),
            }


train_ds = list(read("train"))
dev_ds = list(read("dev"))
test_ds = list(read("test"))
print(len(train_ds), len(dev_ds), len(test_ds))
```

接下来，将数据集加载到程序中，并打印一小部分数据观察一下数据集的特点，代码如下：

```python
for data in train_ds[:5]:
    print(data)
```

text表示的是评论文本，label表示的是标签，1表示文本的情感倾向是正向的，0表示文本的情感倾向是负向的。qid表示数据的编号，qid出现在测试集中，在训练集合里面数据的编号没有，所以qid为空。

#### 3.1.2 构造词表

读取数据后，需要构造一个词典，把每个词都转化成一个ID，以便于神经网络训练。代码如下：

> **注意：**
>
> 在代码中我们使用了一个特殊的单词"[UNK]"，用于表示词表中没有覆盖到的词。之所以使用"[UNK]"这个符号，是为了处理某一些词，在测试数据中有，但训练数据没有的现象。

```python
def build_vocab(texts, stopwords=(), num_words=None, min_freq=10):
    word_counts = defaultdict(int)
    for text in texts:
        # 对中文文本分词并统计词频
        for word in jieba.cut(text):
            if word.strip() and word not in stopwords:
                word_counts[word] += 1

    words = [word for word, count in word_counts.items() if count >= min_freq]
    words.sort(key=word_counts.get, reverse=True)
    if num_words is not None:
        words = words[:max(0, num_words - 2)]
    vocabulary = ["[PAD]", "[UNK]"] + words
    return {word: index for index, word in enumerate(vocabulary)}


# 以下停用词仅用作示例，具体停用词的选择需要根据具体语料库调整。
stopwords = {"的", "吗", "吧", "呀", "呜", "呢", "呗"}
# 用训练集构建词表，再用同一词表编码验证集和测试集
vocab = build_vocab((item["text"] for item in train_ds), stopwords, min_freq=5)
pad_id, unk_id = vocab["[PAD]"], vocab["[UNK]"]

# 保存词汇表
Path("vocab.json").write_text(json.dumps(vocab, ensure_ascii=False), encoding="utf-8")
```

#### 3.1.3 分词并转换成id

在完成word2id词典假设之后，我们还需要进一步处理原始语料，把语料中的所有句子都处理成ID序列，代码如下：

在转换成 ID 之前，先看结巴分词如何把一句话切成词。

```python
max_seq_len = 256


def encode(text):
    tokens = [word for word in jieba.cut(text) if word.strip()]
    input_ids = [vocab.get(word, unk_id) for word in tokens[:max_seq_len]]
    return input_ids or [unk_id]


text = "选择珠江花园的原因就是方便，有电动扶梯直接到达海边，周围餐馆、食廊、商场、超市、摊位一应俱全。"
segment_text = [word for word in jieba.cut(text) if word.strip()]
print("分词后的文本:", segment_text)
print("把分词后的文本转换成id:", encode(text))
```

上面的 encode 函数先分词，再用同一份词表将词转换成 ID，并把长度限制在 256 词以内。

```python
# 把语料转换为id序列
def convert_example(example):
    input_ids = torch.tensor(encode(example["text"]), dtype=torch.long)
    valid_length = input_ids.numel()
    return input_ids, valid_length, int(example["label"])


train_samples = [convert_example(example) for example in train_ds]
dev_samples = [convert_example(example) for example in dev_ds]
```

#### 3.1.4 组装成mini-batch

接下来，我们就可以开始把原始语料中的每个句子通过截断和填充，转换成一个固定长度的句子，并将所有数据整理成mini-batch，用于训练模型，代码如下：

在组装 mini-batch 数据前，先看 torch.stack 如何堆叠等长向量，以及 pad_sequence 如何把不同长度的向量补齐。最后用同样的操作把输入 ID 和标签打成一批。

```python
# 构建a，b，c三个向量
a = torch.tensor([1, 2, 3, 4])
b = torch.tensor([3, 4, 5, 6])
c = torch.tensor([5, 6, 7, 8])
print("堆叠（Stacked）数据后:", torch.stack((a, b, c)), sep="\n")

# 构建三个长度不同的向量
b = torch.tensor([5, 6, 7])
c = torch.tensor([8, 9])
print("对齐（Padded）数据后:", pad_sequence((a, b, c), batch_first=True), sep="\n")

# 构造一个小的样本，包含输入id和label
data = [(a, 1), (b, 0), (c, 1)]
ids, labels = zip(*data)
print("id的输出:", pad_sequence(ids, batch_first=True), sep="\n")
print("标签的输出:", torch.tensor(labels), sep="\n")
```

```python
batch_size = 64


def batchify_fn(samples):
    input_ids, lengths, labels = zip(*samples)
    sentences = pad_sequence(input_ids, batch_first=True, padding_value=pad_id)
    return sentences, torch.tensor(lengths), torch.tensor(labels)


train_loader = DataLoader(
    train_samples, batch_size=batch_size, shuffle=True, collate_fn=batchify_fn
)
# 验证集带标签，用于评估。原测试集只用于示例预测。
test_loader = DataLoader(
    dev_samples, batch_size=batch_size, shuffle=False, collate_fn=batchify_fn
)
sentences, valid_lengths, labels = next(iter(train_loader))
print(sentences.shape, valid_lengths.shape, labels.shape)
```

迭代器返回三个张量。第一个张量由补齐后的序列组成，完整批次包含 64 条评论，长度由批内最长的序列决定。第二个张量存放每条序列的真实长度，第三个张量存放每条评论的标签。

### 3.2 网络定义

在讲解卷积神经网络的的章节，我们详细列出了每一种神经网络使用基础算子拼装的详细网络配置，但实际上对于一些常用的网络结构，PyTorch 提供了现成的中高层函数支持。下面用于情感分析的长短时记忆模型就使用 [torch.nn.LSTM](https://docs.pytorch.org/docs/stable/generated/torch.nn.LSTM.html) API实现。如果读者对使用基础算子拼装LSTM的内容感兴趣，可以查阅[torch.nn.LSTM](https://docs.pytorch.org/docs/stable/generated/torch.nn.LSTM.html) 类的源代码。

#### 3.2.1 seq2vec的文本表示

在讲解情感分析网络搭建之前，我们先介绍一下seq2vec

句子情感分析的关键技术是如何将文本表示成一个**携带语义的文本向量**。随着深度学习技术的快速发展，目前常用的文本表示技术有LSTM，GRU，RNN等方法。
下面用 PyTorch 的 LSTMEncoder 把输入序列表示成一个语义向量。

![图10：seq2vec示意图](./images/notebook-fig-10.png)

*图10：seq2vec示意图*

`LSTMEncoder` 的核心是 PyTorch 的 LSTM 层。前向时用 `pack_padded_sequence` 告诉 LSTM 每条评论的真实长度。[PyTorch 接口文档](https://docs.pytorch.org/docs/stable/generated/torch.nn.utils.rnn.pack_padded_sequence.html)

+ LSTMEncoder：
    + get_input_dim : encoder 的输入的维度
    + get_output_dim : encoder 的输出维度
    + forward : 前向传播的逻辑

LSTMEncoder核心实现代码如下：

```python
class LSTMEncoder(nn.Module):
    def __init__(self, input_size, hidden_size, num_layers=1, bidirectional=False, dropout=0.0):
        super().__init__()
        self.input_size = input_size
        self.hidden_size = hidden_size
        self.bidirectional = bidirectional
        self.lstm_layer = nn.LSTM(
            input_size=input_size,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            bidirectional=bidirectional,
            dropout=dropout if num_layers > 1 else 0.0,
        )

    def get_input_dim(self):
        return self.input_size

    def get_output_dim(self):
        return self.hidden_size * (2 if self.bidirectional else 1)

    def forward(self, inputs, sequence_length):
        # pack_padded_sequence 按真实长度读取，每条序列末尾的补零不参与计算
        packed = pack_padded_sequence(
            inputs, sequence_length.cpu(), batch_first=True, enforce_sorted=False
        )
        _, (last_hidden, _) = self.lstm_layer(packed)
        if self.bidirectional:
            return torch.cat((last_hidden[-2], last_hidden[-1]), dim=1)
        return last_hidden[-1]
```

#### 3.2.2 情感分析网络

![图11：情感分析网络](./images/notebook-fig-11.png)

*图11：情感分析网络*

上图显示的是情感分析网络，分为文本向量化，序列学习，特征学习，分类四部分：

1.文本向量化：这部分的作用就是把文本id的形式转换成稠密的向量的形式；

2.序列学习：序列学习是seq2vec层，具体使用的是双向LSTM用来学习文本序列的相关关系；

3.特征学习：特征学习使用了全连接层，主要是对前面的序列特征进一步学习，得到全局的特征信息；

4.分类：分类是输出层，本质上是一个全连接层，主要是把特征转化成各情感类别的原始分数。训练时将分数直接交给交叉熵，预测时再用 softmax 转成概率。

情感分析网络代码实现如下：

```python
class LSTMModel(nn.Module):
    def __init__(
        self,
        vocab_size,
        num_classes,
        emb_dim=128,
        padding_idx=0,
        lstm_hidden_size=198,
        bidirectional=False,
        lstm_layers=1,
        dropout_rate=0.0,
        fc_hidden_size=96,
    ):
        super().__init__()
        # 文本向量化
        self.embedder = nn.Embedding(vocab_size, emb_dim, padding_idx=padding_idx)
        # 序列学习
        self.lstm_encoder = LSTMEncoder(
            emb_dim, lstm_hidden_size, num_layers=lstm_layers,
            bidirectional=bidirectional, dropout=dropout_rate,
        )
        # 特征学习和分类
        self.fc = nn.Linear(self.lstm_encoder.get_output_dim(), fc_hidden_size)
        self.output_layer = nn.Linear(fc_hidden_size, num_classes)

    def forward(self, text, seq_len):
        # text 的形状是 [batch_size, max_seq_len]，seq_len 保存每条文本的真实长度
        embedded_text = self.embedder(text)
        text_repr = self.lstm_encoder(embedded_text, seq_len)
        features = torch.tanh(self.fc(text_repr))
        return self.output_layer(features)
```

### 3.3 模型训练

在完成模型定义之后，我们就可以开始训练模型了。当训练结束以后，我们可以使用验证集评估一下当前模型的效果，代码如下：

```python
# 定义训练参数
epoch_num = 4
learning_rate = 5e-5
model_kwargs = dict(
    vocab_size=len(vocab),
    num_classes=2,
    emb_dim=256,
    lstm_hidden_size=256,
    lstm_layers=1,
    bidirectional=True,
    dropout_rate=0.2,
    padding_idx=pad_id,
)
print("词表大小:", len(vocab))

# 实例化LSTM模型
model = LSTMModel(**model_kwargs).to(device)
optimizer = torch.optim.Adam(model.parameters(), lr=learning_rate, betas=(0.9, 0.999))
```

```python
losses = []
steps = []


def train(model):
    model.train()
    global_step = 0
    for epoch in range(epoch_num):
        for sentences, valid_lengths, labels in train_loader:
            optimizer.zero_grad()
            logits = model(sentences.to(device), valid_lengths)
            loss = F.cross_entropy(logits, labels.to(device))
            loss.backward()
            optimizer.step()

            global_step += 1
            if global_step % 100 == 0:
                losses.append(loss.item())
                steps.append(global_step)
                print(f"epoch {epoch + 1}, step {global_step}, loss {losses[-1]:.3f}")


train(model)

# 保存模型参数和优化器参数
checkpoint_dir = Path("checkpoint")
checkpoint_dir.mkdir(exist_ok=True)
torch.save(model.state_dict(), checkpoint_dir / "sentiment_classifier.pt")
torch.save(optimizer.state_dict(), checkpoint_dir / "sentiment_classifier_optimizer.pt")
```

训练代码每 100 步打印一次当前损失。可以把记录下来的损失画出来观察训练过程。训练轮数增加后，也要留意验证集表现是否同时改善。

### 3.4 模型评估
在模型训练阶段，保存了训练完成的模型参数。因此在模型评估阶段，首先需要加载保存到磁盘的模型参数，在获得完整的模型之后，利用验证集开始进行模型评估。

```python
@torch.no_grad()
def evaluate(model):
    model.eval()
    tp, tn, fp, fn = 0, 0, 0, 0

    for sentences, valid_lengths, labels in test_loader:
        logits = model(sentences.to(device), valid_lengths)
        predicted = logits.argmax(dim=1).cpu()
        tp += ((predicted == 1) & (labels == 1)).sum().item()
        fp += ((predicted == 1) & (labels == 0)).sum().item()
        tn += ((predicted == 0) & (labels == 0)).sum().item()
        fn += ((predicted == 0) & (labels == 1)).sum().item()

    accuracy = (tp + tn) / (tp + tn + fp + fn)
    print(f"TP: {tp}\nFP: {fp}\nTN: {tn}\nFN: {fn}")
    print(f"Accuracy: {accuracy:.4f}")


# 重新实例化模型并加载训练好的参数
model = LSTMModel(**model_kwargs).to(device)
state_dict = torch.load(
    checkpoint_dir / "sentiment_classifier.pt", map_location=device, weights_only=True
)
model.load_state_dict(state_dict)
evaluate(model)
```

准确率是预测正确的样本占验证集总样本数的比例。TP、FP、TN、FN 分别是真正例、假正例、真负例和假负例的数量。

### 3.5 模型预测
模型预测部分就是把文本转换成Tensor形式的ID行时候，利用模型预测得到输出，然后选取概率最大值的索引就行了。

```python
label_map = {0: "negative", 1: "positive"}
text = test_ds[0]["text"]
input_ids = encode(text)
valid_lengths = torch.tensor([len(input_ids)])
sentences = torch.tensor([input_ids], dtype=torch.long, device=device)

model.eval()
with torch.no_grad():
    probabilities = model(sentences, valid_lengths).softmax(dim=-1)
    label = label_map[probabilities.argmax(dim=-1).item()]
print(f"Data: {text}\tLabel: {label}")
```

## 引用

[1] [维基百科：情感分析](https://zh.wikipedia.org/zh-hans/文本情感分析)

[2] [维基百科：RNN](https://en.wikipedia.org/wiki/Recurrent_neural_network)

[3] [维基百科：LSTM](https://en.wikipedia.org/wiki/Long_short-term_memory)

[4] [bilibili：肥伦秀](https://www.bilibili.com/video/av40396494?from=search&seid=9852893210841347755)

[5] [知乎：GIF动图一步一步看懂LSTM和GRU](https://zhuanlan.zhihu.com/p/81549798)

[6] [Understanding LSTMs](https://colah.github.io/posts/2015-08-Understanding-LSTMs/)
