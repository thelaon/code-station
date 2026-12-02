# Python示例参考答案

适用于代码航站v0.3.0的“Python示例题库.json”。每题10分；B1按空、B2按错处分为两项各5分。以下是一种可行写法，不要求逐字照抄。

## PY-A 第1题 · 两个整数求和

<!-- reference:basics/1 -->
```python
a,b=map(int,input().split())
print(a+b)
```

## PY-A 第2题 · 中文与字符计数

<!-- reference:basics/2 -->
```python
text=input()
print(len(text))
```

## PY-A 第3题 · 读取成绩素材

<!-- reference:basics/3 -->
```python
from pathlib import Path
values=Path("scores.txt").read_text(encoding="utf-8").split()
print(sum(map(int,values)))
```

## PY-A 第4题 · 生成结果文件

<!-- reference:basics/4 -->
```python
from pathlib import Path
text=Path("C:/素材/message.txt").read_text(encoding="utf-8")
Path("C:/KS/answer.txt").write_text(text.upper(),encoding="utf-8")
print(len(text))
```

## PY-B 第1题 · 填空

<!-- reference:exercises/1 -->
```python
a,b=map(int,input().split())
x=a+1
y=b*2
print(x,y)
```

## PY-B 第2题 · 改错

<!-- reference:exercises/2 -->
```python
n=int(input())
total=0
for i in range(1,n+1): #****
    total+=i #****
print(total)
```

## PY-B 第3题 · 函数

<!-- reference:exercises/3 -->
```python
a,b,c=map(int,input().split())
print(max(a,b,c))
```

## PY-C 第1题 · SQLite成绩数据库

<!-- reference:libraries/1 -->
```python
import sqlite3
c=sqlite3.connect("result.db")
c.execute("create table scores(name text, score integer)")
c.executemany("insert into scores values(?,?)",[("小林",82),("小周",95)])
c.commit()
c.close()
print("成绩已保存")
```

## PY-C 第2题 · XZ压缩与解压

<!-- reference:libraries/2 -->
```python
import lzma
original="代码航站".encode("utf-8")
packed=lzma.compress(original)
restored=lzma.decompress(packed)
print(restored.decode("utf-8"))
print(restored==original)
```

## PY-C 第3题 · UTC转换上海时间

<!-- reference:libraries/3 -->
```python
from datetime import datetime
from zoneinfo import ZoneInfo
start=datetime(2024,1,1,12,tzinfo=ZoneInfo("UTC"))
print(start.astimezone(ZoneInfo("Asia/Shanghai")).strftime("%Y-%m-%d %H:%M %z"))
```

## PY-C 第4题 · Jieba默认词典分词

<!-- reference:libraries/4 -->
```python
import jieba
print('/'.join(jieba.lcut('我来到北京清华大学')))
print('/'.join(jieba.lcut('我爱北京天安门。')))
print(jieba.__version__)
```

## PY-C 第5题 · Jieba小词典的三种模式

<!-- reference:libraries/5 -->
```python
import jieba
s='南京市长江大桥'
print('/'.join(jieba.lcut(s,HMM=False)))
print('/'.join(jieba.lcut(s,cut_all=True)))
print('/'.join(jieba.lcut_for_search(s)))
```

## PY-C 第6题 · NumPy矩阵运算

<!-- reference:libraries/6 -->
```python
import numpy as np
a=np.arange(6).reshape(2,3)
print((a+np.array([10,20,30])).tolist())
print(a.sum(axis=0).tolist(),a.mean(axis=1).tolist())
print(a[:,::-1].tolist())
```

SQLite题核对指定表的数据，不比较数据库二进制布局；文件题按指定输出文件字节和标准输出判分。B2只能改指定行，修改行末需要 #****。Jieba与NumPy使用应用固定资源，因此词典、版本与输出顺序以题面示例为准。

这些示例由[thelaon](https://github.com/thelaon)独立编写并使用AI辅助整理，自有可许可部分按同目录[MIT许可](LICENSE)提供，不覆盖另行导入的题库。
