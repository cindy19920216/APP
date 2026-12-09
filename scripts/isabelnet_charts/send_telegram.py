# -*- coding: utf-8 -*-
"""
public/data/isabelnet_charts_history.json의 최신 페이지(history[0], 오늘의 차트 5개)를
텔레그램 봇으로 전송한다(이미지 1장 + 한글 캡션 1개 메시지, 총 5개 메시지).

"ISABELNET 오늘의 차트 번역+PDF 알림" 스케줄 작업에서 PDF/푸시 알림과 별도로 호출된다.
TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID 환경변수가 없으면 아무 것도 하지 않고
조용히 종료한다(에러 없이) — 텔레그램 연동은 선택 사항이라 필수 값이 비어 있어도
PDF/푸시 알림 쪽은 그대로 진행되어야 하기 때문.
"""
import html
import json
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CIRCLED = ['①', '②', '③', '④', '⑤']


def main():
    token = os.environ.get('TELEGRAM_BOT_TOKEN')
    chat_id = os.environ.get('TELEGRAM_CHAT_ID')
    if not token or not chat_id:
        print('TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID 없음 — 텔레그램 전송 조용히 건너뜀')
        return 0

    import requests  # 환경변수 없을 때는 import조차 안 하도록 지연 임포트

    history_path = os.path.join(BASE, 'public/data/isabelnet_charts_history.json')
    if not os.path.exists(history_path):
        print('isabelnet_charts_history.json 없음 — 조용히 종료')
        return 0
    data = json.load(open(history_path, encoding='utf-8'))
    if not data:
        print('history 배열이 비어있음 — 조용히 종료')
        return 0
    entry = data[0]

    ok_count = 0
    for i, c in enumerate(entry['charts']):
        title = html.escape(c.get('titleKo') or c['title'])
        desc = html.escape(c.get('descKo') or c.get('desc') or '')
        credit = html.escape(c['credit'])
        date = html.escape(c['date'])
        mark = CIRCLED[i] if i < len(CIRCLED) else str(i + 1)
        caption = f"<b>{mark} {title}</b>\n\n{desc}\n\n<i>{credit} · {date}</i>"
        img_path = os.path.join(BASE, 'public', c['image'].lstrip('/'))
        if not os.path.exists(img_path):
            print(f'{i + 1}번 이미지 없음, 건너뜀: {img_path}')
            continue
        with open(img_path, 'rb') as f:
            resp = requests.post(
                f'https://api.telegram.org/bot{token}/sendPhoto',
                data={'chat_id': chat_id, 'parse_mode': 'HTML', 'caption': caption},
                files={'photo': f},
                timeout=30,
            )
        body = resp.json()
        print(i + 1, resp.status_code, body.get('ok'), body.get('description', ''))
        if resp.ok and body.get('ok'):
            ok_count += 1

    print(f'텔레그램 전송 완료: {ok_count}/{len(entry["charts"])}건, runDate={entry["runDate"]}')
    return 0 if ok_count > 0 else 1


if __name__ == '__main__':
    sys.exit(main())
