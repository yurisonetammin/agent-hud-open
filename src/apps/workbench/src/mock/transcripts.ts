// The demo's transcripts, oldest item first. One is long enough to page
// through; one carries every kind of hostile text the page must show as
// text and nothing more.
import type { Item } from "@agent-hud/protocol/workbench";
import type { At } from "./catalog.ts";

/** Markup, a script URL, a tracking pixel and a file link, as a model might
 * quote them back, in one transcript. */
export const hostile =
  '<img src=x onerror="window.__xss=1"> [点我](javascript:window.__xss=2) ' +
  "![追踪像素](https://tracker.invalid/p.png) [本地文件](file:///C:/Windows/win.ini) " +
  "<script>window.__xss=3</script> &lt;b&gt;原本就是转义文本&lt;/b&gt;";

export function transcripts(at: At): Record<string, Item[]> {
  const item = (
    itemId: string,
    turnId: string,
    kind: Item["kind"],
    role: Item["role"],
    text: string,
    secondsAgo: number,
    rest: Partial<Item> = {},
  ): Item => ({
    itemId,
    turnId,
    kind,
    role,
    text,
    at: at(secondsAgo),
    ...rest,
  });
  // Three items to a turn, 25 turns: three pages at 30.
  const long: Item[] = [];
  for (let turn = 1; turn <= 25; turn += 1) {
    const secondsAgo = 3000 - turn * 60;
    long.push(
      item(
        `i_long_${turn}_1`,
        `t_long_${turn}`,
        "prompt",
        "user",
        `第 ${turn} 轮：检查第 ${turn} 组用例。`,
        secondsAgo,
      ),
      item(
        `i_long_${turn}_2`,
        `t_long_${turn}`,
        "text",
        "assistant",
        `第 ${turn} 组：12 项通过，1 项跳过。`,
        secondsAgo - 20,
        {
          turnState: "completed",
        },
      ),
      item(
        `i_long_${turn}_3`,
        `t_long_${turn}`,
        "toolSummary",
        "tool",
        `已读取 tests/group_${turn}.rs`,
        secondsAgo - 10,
        {
          cut: true,
        },
      ),
    );
  }
  return {
    s_cur_ide_1: [
      item(
        "i_ide_1",
        "t_20",
        "prompt",
        "user",
        "登录后页面是白的，帮我看看。",
        320,
      ),
      item(
        "i_ide_2",
        "t_20",
        "text",
        "assistant",
        "先看路由守卫：token 为空时直接返回了空组件。",
        310,
        {
          turnState: "completed",
        },
      ),
      item(
        "i_ide_3",
        "t_21",
        "prompt",
        "user",
        "把用户贴过来的这段原样显示出来：",
        305,
      ),
      item("i_ide_4", "t_21", "text", "assistant", hostile, 300, {
        turnState: "completed",
      }),
      item(
        "i_ide_5",
        "t_21",
        "fileSummary",
        "tool",
        "改动了 src/guard.ts",
        301,
        { cut: true },
      ),
    ],
    s_cur_ide_2: [
      item("i_ide2_1", "t_31", "prompt", "user", "给按钮组件补一份文档。", 45),
      item(
        "i_ide2_2",
        "t_31",
        "plan",
        "assistant",
        "## 计划\n1. 列出 props\n2. 每个写一句示例",
        44,
      ),
      item("i_ide2_3", "t_31", "outcome", "system", "等待计划确认", 43, {
        turnState: "running",
      }),
    ],
    s_cx_desk_1: long,
    s_cx_cli_1: [
      item("i_cli_1", "t_95", "prompt", "user", "把迁移脚本改成幂等的。", 200),
      item(
        "i_cli_2",
        "t_95",
        "toolSummary",
        "tool",
        "运行了迁移（输出已省略）",
        190,
        { cut: true },
      ),
      item(
        "i_cli_3",
        "t_95",
        "text",
        "assistant",
        "第二次运行时会在第 14 行重复建表，我先修这里。",
        185,
        {
          turnState: "running",
        },
      ),
    ],
    s_zcode_1: [
      item(
        "i_zc_1",
        "t_88",
        "prompt",
        "user",
        "M1-W26-Z81 计算 516+283，用 send_message 回传标记和答案。",
        70,
      ),
      item(
        "i_zc_2",
        "t_88",
        "text",
        "assistant",
        "已回传：**799**（516+283）。",
        60,
        { turnState: "completed" },
      ),
      item("i_zc_3", "t_88", "outcome", "system", "回信已送达原发送者", 60),
    ],
    s_wb_1: [
      item("i_wb_1", "t_44", "prompt", "user", "计算 352+469 并回传。", 905),
      item(
        "i_wb_2",
        "t_44",
        "text",
        "assistant",
        "这个会话要等当前一轮结束才会收到消息。",
        900,
        {
          turnState: "running",
        },
      ),
    ],
    s_cur_agent_1: [
      item(
        "i_ca_1",
        "t_7",
        "prompt",
        "user",
        "记一下今天读到的三篇文章。",
        2500,
      ),
      item(
        "i_ca_2",
        "t_7",
        "text",
        "assistant",
        "已记入 *调研笔记*，见 `notes/2026-12.md`。",
        2400,
        {
          turnState: "completed",
        },
      ),
    ],
    s_oc_1: [
      item("i_oc_1", "t_12", "prompt", "user", "整理本周周报。", 25),
      item(
        "i_oc_2",
        "t_12",
        "text",
        "assistant",
        "本周完成 3 项，延期 1 项。",
        22,
        { turnState: "running" },
      ),
    ],
    s_acme_1: [
      item(
        "i_acme_1",
        "t_1",
        "prompt",
        "user",
        "外部适配器接入后的第一条消息。",
        6000,
      ),
      item(
        "i_acme_2",
        "t_1",
        "text",
        "assistant",
        "适配器声明的能力都还是未知，等宿主探测。",
        5990,
      ),
    ],
  };
}
