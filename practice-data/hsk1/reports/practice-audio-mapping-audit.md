# Báo cáo Audio Mapping Audit (Practice HSK1)

## 1. Tổng quan File MP3 vật lý
- Thư mục: `backend/public/media/practice/hsk1/audio/`
- Tổng số file: **37** file MP3 (182.90 MB)

| File | Size (bytes) | SHA-256 (prefix) |
| :--- | :---: | :--- |
| `01-1.mp3` | 1730769 | `43261a108821` |
| `01-2.mp3` | 1154403 | `0819acdd0572` |
| `01-3.mp3` | 2709629 | `f87e944af8d2` |
| `01-4.mp3` | 2580897 | `466d70c3f4cb` |
| `01-5.mp3` | 2761038 | `c907d2574b45` |
| `02-1.mp3` | 1790537 | `87c68e06c013` |
| `02-2.mp3` | 1169031 | `1827532931b2` |
| `02-3.mp3` | 2527399 | `715d35a0c62b` |
| `02-4.mp3` | 2627291 | `e8686d03b752` |
| `02-5.mp3` | 2507755 | `07c15c894d2c` |
| `03-1.mp3` | 8239647 | `f1b37a703d70` |
| `03-2.mp3` | 2975033 | `2d3508b2d097` |
| `04-1.mp3` | 8087928 | `3cb8b0c5fc0c` |
| `04-2.mp3` | 2898546 | `e84f1f9662e3` |
| `05-1.mp3` | 8414772 | `cb3e71394eca` |
| `05-2.mp3` | 4114808 | `ef4c3d9b64a6` |
| `06-1.mp3` | 8520933 | `91ae6b7e7158` |
| `06-2.mp3` | 3215777 | `c37f67474742` |
| `07-1.mp3` | 8479973 | `96cdaa522fd0` |
| `07-2.mp3` | 3344091 | `c0b076865104` |
| `08-1.mp3` | 8126798 | `5263722f3351` |
| `08-2.mp3` | 3191536 | `e7830a35cf78` |
| `09-1.mp3` | 8229616 | `98cc24d07ac4` |
| `09-2.mp3` | 3315670 | `c1e82df2dfe5` |
| `10-1.mp3` | 8052819 | `d82e8b1e83a7` |
| `10-2.mp3` | 4310831 | `c1eb093fc8fd` |
| `11-1.mp3` | 9452982 | `603053389995` |
| `11-2.mp3` | 1946017 | `e87fa1b42999` |
| `12-1.mp3` | 9631451 | `8b7de221eed3` |
| `12-2.mp3` | 3164786 | `51cfef3b96d5` |
| `13-1.mp3` | 9555800 | `8f11e387ea1f` |
| `13-2.mp3` | 3174817 | `640f7b44e46c` |
| `14-1.mp3` | 9681188 | `9d3bf35d5273` |
| `14-2.mp3` | 3081613 | `6171a4fd29b3` |
| `15-1.mp3` | 9743464 | `2b88008271a6` |
| `15-2.mp3` | 3144306 | `b610fa01ecdb` |
| `16 HSK（一级）模拟试卷.mp3` | 14126602 | `eea42941deb8` |

## 2. Đối chiếu Database (HSK1-WORKBOOK-L01..L15 & HSK1-MOCK-01)

| Collection | Version | Set | Skill | Set audioUrl | Questions có sourceAudio | File exists |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v1 (PUBLISHED) | `HSK1-L01-PRONUNCIATION` | PHONETICS | `/media/practice/hsk1/audio/01-1.mp3` | 2/7 | ✅ |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v1 (PUBLISHED) | `HSK1-L01-INITIALS` | LISTENING | `/media/practice/hsk1/audio/01-3.mp3` | 20/20 | ✅ |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v1 (PUBLISHED) | `HSK1-L01-FINALS` | LISTENING | `/media/practice/hsk1/audio/01-4.mp3` | 20/20 | ✅ |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v1 (PUBLISHED) | `HSK1-L01-TONES` | LISTENING | `/media/practice/hsk1/audio/01-5.mp3` | 20/20 | ✅ |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v1 (PUBLISHED) | `HSK1-L01-DIALOGUE` | READING | `null` | 0/4 | N/A |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v1 (PUBLISHED) | `HSK1-L01-HANZI` | HANZI | `null` | 0/11 | N/A |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v2 (IN_REVIEW) | `HSK1-L01-PRONUNCIATION-V2` | PHONETICS | `/media/practice/hsk1/audio/01-1.mp3` | 2/7 | ✅ |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v2 (IN_REVIEW) | `HSK1-L01-INITIALS-V2` | LISTENING | `/media/practice/hsk1/audio/01-3.mp3` | 20/20 | ✅ |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v2 (IN_REVIEW) | `HSK1-L01-FINALS-V2` | LISTENING | `/media/practice/hsk1/audio/01-4.mp3` | 20/20 | ✅ |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v2 (IN_REVIEW) | `HSK1-L01-TONES-V2` | LISTENING | `/media/practice/hsk1/audio/01-5.mp3` | 20/20 | ✅ |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v2 (IN_REVIEW) | `HSK1-L01-DIALOGUE-V2` | READING | `null` | 0/4 | N/A |
| `HSK1-WORKBOOK-L01` (IN_REVIEW) | v2 (IN_REVIEW) | `HSK1-L01-HANZI-V2` | HANZI | `null` | 0/11 | N/A |
| `HSK1-WORKBOOK-L02` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L03` (PUBLISHED) | v1 (PUBLISHED) | `HSK1-L03-LISTENING` | LISTENING | `/media/practice/hsk1/audio/03-1.mp3` | 12/12 | ✅ |
| `HSK1-WORKBOOK-L03` (PUBLISHED) | v1 (PUBLISHED) | `HSK1-L03-READING` | READING | `null` | 0/18 | N/A |
| `HSK1-WORKBOOK-L03` (PUBLISHED) | v1 (PUBLISHED) | `HSK1-L03-PHONETICS` | PHONETICS | `/media/practice/hsk1/audio/03-2.mp3` | 16/16 | ✅ |
| `HSK1-WORKBOOK-L03` (PUBLISHED) | v1 (PUBLISHED) | `HSK1-L03-HANZI` | HANZI | `null` | 0/4 | N/A |
| `HSK1-WORKBOOK-L04` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L05` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L06` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L07` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L08` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L09` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L10` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L11` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L12` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L13` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L14` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-WORKBOOK-L15` (DRAFT) | v1 (DRAFT) | *(0 sets)* | - | - | - | - |
| `HSK1-MOCK-01` (DRAFT) | v1 (DRAFT) | `HSK1-MOCK-TEST-01` | MOCK_TEST | `/media/practice/hsk1/audio/16 HSK（一级）模拟试卷.mp3` | 0/0 | ✅ |
