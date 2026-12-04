/* ================================================================
 * src/tools/board/insert.ts
 *
 * 往 Excalidraw 场景里插入白板元素。
 *
 * 关键顺序（实测）：
 *   1. updateScene 先把 image 元素写进场景
 *   2. addFiles 再把文件登记进 Excalidraw 的文件表
 * 反过来的话 addNewImagesToImageCache 找不到已初始化的图片元素，
 * 图片只会停在灰块占位。
 * ============================================================== */

import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
} from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { FileId } from '@excalidraw/excalidraw/element/types';
import type { BoardCardItem } from './pool';

/** 卡牌在画布上的默认尺寸（保持 744×1040 卡图比例，约 1/4 大小）。 */
export const CARD_WIDTH = 190;
export const CARD_HEIGHT = 266;
export const NOTE_WIDTH = 300;
export const NOTE_HEIGHT = 180;

function sceneCenter(
  api: ExcalidrawImperativeAPI,
  offset = 0,
): { x: number; y: number } {
  const state = api.getAppState();
  const zoom = state.zoom?.value || 1;
  const width = state.width || window.innerWidth;
  const height = state.height || window.innerHeight;
  return {
    x: (width / 2 - state.scrollX) / zoom + offset,
    y: (height / 2 - state.scrollY) / zoom + offset,
  };
}

/**
 * 插入一张卡。
 *
 * @param imageUrl 已经决定好的显示地址：SW 缓存代理或远程原图
 * @param offset   层叠偏移，连续插多张时错开一点
 */
export function insertBoardCard(
  api: ExcalidrawImperativeAPI,
  card: BoardCardItem,
  imageUrl: string,
  offset = 0,
): void {
  const center = sceneCenter(api, offset);
  const fileId = `board_file_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}` as FileId;

  const elements = convertToExcalidrawElements(
    [
      {
        type: 'image',
        x: center.x - CARD_WIDTH / 2,
        y: center.y - CARD_HEIGHT / 2,
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        fileId,
        status: 'saved',
        scale: [1, 1],
      },
    ] as Parameters<typeof convertToExcalidrawElements>[0],
  );

  api.updateScene({
    elements: [...api.getSceneElements(), ...elements],
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  api.addFiles([
    {
      id: fileId,
      dataURL: imageUrl as Parameters<
        ExcalidrawImperativeAPI['addFiles']
      >[0][number]['dataURL'],
      mimeType: 'image/png',
      created: Date.now(),
    },
  ]);
}

/** 插入一张便签：圆角矩形 + 绑定文本，双击即可编辑。 */
export function insertBoardNote(
  api: ExcalidrawImperativeAPI,
  offset = 0,
): void {
  const center = sceneCenter(api, offset);
  const elements = convertToExcalidrawElements(
    [
      {
        type: 'rectangle',
        x: center.x - NOTE_WIDTH / 2,
        y: center.y - NOTE_HEIGHT / 2,
        width: NOTE_WIDTH,
        height: NOTE_HEIGHT,
        backgroundColor: '#fff4c7',
        strokeColor: '#c59b46',
        fillStyle: 'solid',
        strokeWidth: 2,
        roundness: { type: 3 },
        label: {
          text: '便签',
          fontSize: 20,
          textAlign: 'left',
          verticalAlign: 'top',
          strokeColor: '#2c2c2c',
        },
      },
    ] as Parameters<typeof convertToExcalidrawElements>[0],
  );

  api.updateScene({
    elements: [...api.getSceneElements(), ...elements],
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}

/** 生成一张空白新盘的初始数据（浅纸色背景）。 */
export function emptyBoardData(): {
  elements: [];
  appState: { viewBackgroundColor: string };
} {
  return { elements: [], appState: { viewBackgroundColor: '#f7f4ec' } };
}
