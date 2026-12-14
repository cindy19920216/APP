"""한국 PC에서 돌리는 Capitulation Index 원자료 수집기.

금융투자협회(신용융자 잔고)는 해외 IP(GitHub Actions)의 접속을 막고, investing.com(VKOSPI)도
데이터센터 IP를 막을 수 있다. 그래서 이 PC가
매주 data/kr_flows/ 의 CSV들을 최신으로 이어 받아 커밋·push하고, push가 GitHub의
지수 갱신 작업(weekly_capitulation_index_update.yml)을 깨운다.

    python scripts/collect_kr_flows.py            # 수집 + 커밋 + push
    python scripts/collect_kr_flows.py --no-push  # 수집만

Windows 작업 스케줄러 'HerenciaAPP-CollectKrFlows'가 매주 월요일 06:30에 실행한다
(그 시각에 PC가 꺼져 있었으면 다음에 켜졌을 때 실행).
"""
import argparse
import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))

import kospi_capitulation_index as k  # noqa: E402

GIT_ID = ["-c", "user.name=AGENT", "-c", "user.email=cindy19920216@gmail.com"]


def git(*args, check=True):
    print("$ git", " ".join(args))
    return subprocess.run(["git", *args], cwd=ROOT, check=check, text=True,
                          capture_output=True, encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-push", action="store_true")
    a = ap.parse_args()
    end = datetime.now().strftime("%Y%m%d")

    if not a.no_push:
        git("pull", "-q", "--rebase", "--autostash", "origin", "main")

    flows = k.update_naver_investor_trend(end)
    print(f"네이버 투자자 순매수: {len(flows)}일, 마지막 {flows.index.max():%Y-%m-%d}")
    credit = k.update_kofia_credit_balance(end)
    print(f"KOFIA 신용융자 잔고: {len(credit)}일, 마지막 {credit.index.max():%Y-%m-%d}")
    vk = k.update_vkospi_investing(end)
    print(f"investing.com VKOSPI: {len(vk)}일, 마지막 {vk.index.max():%Y-%m-%d}")

    if a.no_push:
        return
    git("add", k.KR_FLOWS_DIR)
    if git("diff", "--cached", "--quiet", check=False).returncode == 0:
        print("새 데이터 없음 — 커밋 생략")
        return
    git(*GIT_ID, "commit", "-q", "-m",
        f"data: 한국 수급 원자료 갱신 {datetime.now():%Y-%m-%d} (네이버 투자자 순매수·KOFIA 신용융자·VKOSPI)")
    git("push", "-q", "origin", "HEAD:main")
    print("push 완료 — GitHub 지수 갱신 작업이 이어서 돈다.")


if __name__ == "__main__":
    main()
