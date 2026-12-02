# 쇼츠 하이라이트 찾기

AI머니(@aisuwang) · 깃허브 체험 도구 · MIT

**바로 열기:** https://kabarunnie.github.io/shorts-highlight-finder/ (설치·가입·결제 없음)

긴 영상 하나를 넣으면 **쇼츠로 자를 만한 구간**을 골라 주는 정적 페이지입니다. 이번 주 깃허브 트렌딩(파이썬 부문)에 오른 **[AutoClip](https://github.com/zhouxiaoka/autoclip)**(zhouxiaoka/autoclip, MIT License, 오픈소스 OpusClip 대안)이 하는 일을 설치 없이 원리만 체험해 보도록 만들었습니다. AutoClip 코드를 가져오지 않은 별도 구현이며, AutoClip 팀과 관계없는 개인 제작물입니다.

## 쓰는 법

1. 링크를 열고 내 영상 파일을 고릅니다(또는 「샘플 영상으로 해 보기」).
2. 클립 길이(15~60초)와 개수를 고르고 「하이라이트 찾기」.
3. 추천 구간을 「미리보기」로 확인하고, 「세로 클립 저장」(9:16 가운데 자르기, 실시간 녹화) 또는 「ffmpeg 명령 복사」로 내 컴퓨터에서 고화질로 자릅니다.
4. 자막(SRT·VTT)을 붙여 넣으면 질문·숫자·「꿀팁·핵심·무료」 같은 단어가 나오는 구간에 점수를 더 줍니다.

## 고르는 방식

| 단계 | AutoClip(설치형) | 이 페이지 |
|---|---|---|
| 말 알아듣기 | Whisper·SenseVoice 자막 | 내가 가진 자막을 붙여 넣으면 사용 |
| 하이라이트 고르기 | AI 모델(로컬 Ollama 또는 API)이 내용을 읽고 판단 | 0.5초 단위 소리 크기(60%) + 직전 6초보다 커진 정도(40%) + 자막 단어 점수 |
| 세로 변환 | 스마트 리프레이밍(구도 자동 맞춤) | 가운데 9:16 자르기 |

소리가 큰 곳이 곧 재밌는 곳은 아닙니다. 내용까지 판단하려면 AutoClip을 설치해 쓰세요.

## 개인정보

- 고른 파일은 브라우저 메모리에서만 읽습니다(`URL.createObjectURL`, Web Audio). 업로드·저장·쿠키 없음.
- 페이지가 받는 요청은 자체 파일(`index.html`, `kit.js`, 샘플 버튼을 누를 때 `sample.mp4`)뿐입니다. 테스트로 확인합니다.
- 내가 찍었거나 쓸 권리가 있는 영상으로만 쓰세요.

## 개발

```bash
npm test   # Node 18+ 내장 테스트, 의존성 없음 (ffmpeg가 있으면 샘플 영상 실제 디코드 테스트도 실행)
```

`kit.js` 순수 로직 · `index.html` 화면 · `test/kit.test.js` · `sample.mp4` ffmpeg로 만든 60초 합성 영상(크림·코랄 화면·18~24초·41~45초에 큰 소리)

## 원작·라이선스

- 원작 아이디어: [zhouxiaoka/autoclip](https://github.com/zhouxiaoka/autoclip) — MIT License
- 이 저장소: MIT License ([LICENSE](LICENSE))
