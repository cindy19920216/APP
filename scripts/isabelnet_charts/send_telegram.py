# -*- coding: utf-8 -*-
"""
public/data/isabelnet_charts_history.json의 최신 페이지(history[0], 오늘의 차트 5개)를
텔레그램 봇으로 전송한다(이미지 1장 + 한글 캡션 1개 메시지, 총 5개 메시지).

TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID 환경변수가 없으면 아무 것도 하지 않고
조용히 종료한다(에러 없이).

중복 방지: 이 history[0]의 runDate를 이미 성공적으로 보낸 적이 있으면(LAST_SENT_PATH에
기록) 다시 보내지 않고 조용히 건너뛴다. 호출하는 쪽(스케줄 작업 프롬프트)은 "오늘 날짜와
가까운가"만 보고 이 스크립트를 부르므로, 실제 중복 여부 판단은 여기서 최종적으로 한다
— 예: 수동으로 미리 한 번 보낸 runDate를 다음날 아침 스케줄이 다시 집어 재전송하는 사고를
막기 위함(2026-12-17에 실제로 겪은 문제).
"""
import html
import json
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CIRCLED = ['①', '②', '③', '④', '⑤']
LAST_SENT_PATH = os.path.expanduser('~/.cache/isabelnet_charts_last_sent_rundate')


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

    last_sent = None
    if os.path.exists(LAST_SENT_PATH):
        last_sent = open(LAST_SENT_PATH, encoding='utf-8').read().strip()
    if last_sent == entry['runDate']:
        print(f"이미 보낸 runDate(={entry['runDate']})라 건너뜀 — 중복 전송 아님")
        return 0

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
    if ok_count > 0:
        os.makedirs(os.path.dirname(LAST_SENT_PATH), exist_ok=True)
        with open(LAST_SENT_PATH, 'w', encoding='utf-8') as f:
            f.write(entry['runDate'])
    return 0 if ok_count > 0 else 1


if __name__ == '__main__':
    sys.exit(main())
