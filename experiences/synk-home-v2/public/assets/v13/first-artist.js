(function () {
  "use strict";

  if (!window.SynkFirst || typeof window.SynkFirst.mount !== "function") return;
  const { root, en, btn, el, copy, feedback } = window.SynkFirst.mount("artist");
  if (!root) return;

  const docLang = (document.documentElement && document.documentElement.lang) || "";
  const isEn = docLang ? docLang.toLowerCase().startsWith("en") : Boolean(en);

  const COPY = isEn
    ? {
        eyebrow: "Two-Part Short Stories",
        title: "Two Scenes with RIVET and NOCTIN",
        lead: "Four members share the same space, each bringing a different warmth to the night. Read the full ensemble scene, or follow a single member from Episode 1 through the Episode 2 finale.",
        fictionNotice: "These fictional short scenes are inspired by each member's personality and way of speaking, not actual events.",
        followLink: "Explore official channels and artist updates",
        labels: {
          group: "Group",
          episode: "Episode",
          member: "Perspective",
          controlsNav: "Story perspective controls",
          flowNav: "Story progression"
        },
        memberHint: "Pick a member to follow their perspective, or choose Both episodes to read Parts 1 and 2 side by side.",
        badgeComplete: "2-Part Complete",
        statusEpisode1: "Reading Episode 1",
        statusEpisode2: "Reading Episode 2 (Finale)",
        statusBoth: "Reading Episodes 1 & 2",
        statusAllMembers: "Showing all four members",
        statusOneMember: function (name) {
          return "Following " + name + "'s perspective";
        },
        btnAllMembers: "All members",
        btnEp1: "Episode 1",
        btnEp2: "Episode 2",
        btnBothEps: "Both episodes",
        followInline: function (name) {
          return "Follow " + name;
        },
        followArcInline: function (name) {
          return "Read " + name + "'s 2-part story";
        },
        nextEpAll: "Continue to Episode 2",
        nextEpMember: function (name) {
          return "Follow " + name + " into Episode 2";
        },
        viewMemberBoth: function (name) {
          return "Read " + name + "'s Episodes 1 & 2 together";
        },
        viewAllBoth: "Read Episodes 1 & 2 together",
        backToEp1: "Back to Episode 1",
        peerPromptEp1: "Same Episode 1 moment, through a teammate's eyes",
        peerPromptEp2: "Same Episode 2 finale, through a teammate's eyes",
        peerPromptBoth: "Follow a teammate across both episodes",
        peerBtn: function (name) {
          return name + "'s perspective";
        },
        showAllBtn: "Show all four members",
        switchGroupBtn: function (otherGroupName) {
          return "Read " + otherGroupName + "'s story";
        },
        restartBtn: "Read again from Episode 1",
        endingHeading: "Episode 2 Finale · Where the Night Settles",
        copyBtn: "Copy story excerpt",
        groups: [
          {
            id: "rivet",
            name: "RIVET",
            seriesTitle: "Small Warmth at the Rainy Studio Door",
            ending: "Hand warmers and throat drops from beside the amp, a cleared hallway and a shared jacket, hot fish-cake soup for the whole crew, and a rare smile caught in the rain—four small gestures come together into the warmest take of the night.",
            members: [
              { key: "Karin", name: "Karin", role: "Leader · Visual · Performer" },
              { key: "Rea", name: "Rea", role: "Main Vocal · Center" },
              { key: "Rui", name: "Rui", role: "Main Rapper · Main Dancer" },
              { key: "Yunseul", name: "Yunseul", role: "Visual · Lead Vocal" }
            ],
            episodes: [
              {
                num: "1",
                title: "Episode 1 · Rainy Practice Room",
                situation: "On a night of pouring rain before filming a new short reel, the four members gather in the practice room—each bringing a small item and an idea of her own.",
                lines: [
                  {
                    memberKey: "Karin",
                    action: "Takes assorted throat drops and hand warmers from her bag, lining them up neatly beside the amp.",
                    dialogue: "Skip the chatter—just the essentials. Take care of your throats first, then we'll run the reel one more time."
                  },
                  {
                    memberKey: "Rea",
                    action: "Strums a light chord on the guitar, glancing out at the rain while patting her stomach.",
                    dialogue: "Come on, on a rainy night like this, picking a hot soup snack first is how our voices really catch fire, right!"
                  },
                  {
                    memberKey: "Rui",
                    action: "Uncrosses her arms, drapes her jacket over a chair by the door, and slides a heavy gear bag neatly out of the hallway path.",
                    dialogue: "Leave it, I'll handle it. Hallway's clear, and my jacket stays right here."
                  },
                  {
                    memberKey: "Yunseul",
                    action: "Waves a vinyl sleeve decorated with an old comedy meme sticker, eyes sparkling by the doorway.",
                    dialogue: "Wait a second! Opening the reel with this comedy face would be hilarious! Oh right—should we record the rain at the door too?"
                  }
                ]
              },
              {
                num: "2",
                title: "Episode 2 · Guests Under the Eaves",
                situation: "Moments later, the front door opens to a rain-soaked staff member returning from an errand, while a tiny neighborhood puppy shelters under the eaves with its owner.",
                lines: [
                  {
                    memberKey: "Karin",
                    action: "Lets a faint smile slip at Yunseul's comedy sticker, then presses the hand warmers and throat drops from the amp into the wet staff member's hands.",
                    dialogue: "Never mind the smile—warm your hands first. We'll eat something hot and wrap for tonight."
                  },
                  {
                    memberKey: "Rea",
                    action: "Her voice jumps half an octave at the sight of the little puppy under the eaves as she grins at both its owner and the staff.",
                    dialogue: "Aww, the little one got rained on! Come on, hot fish-cake soup for the whole crew tonight—let's do it right!"
                  },
                  {
                    memberKey: "Rui",
                    action: "Quietly drapes the jacket from the chair over the rain-soaked staff member's shoulders and holds open the door to the cleared hallway.",
                    dialogue: "Oh, nice and clear. Keep the jacket on—let's head right in."
                  },
                  {
                    memberKey: "Yunseul",
                    action: "Hugs the vinyl sleeve close while capturing the sound of the rain and Karin's fleeting smile on her phone.",
                    dialogue: "Oh right! Your smile just now plus the rain sound makes the warmest opening shot ever! That's totally our hook, isn't it?"
                  }
                ]
              }
            ]
          },
          {
            id: "noctin",
            name: "NOCTIN",
            seriesTitle: "A Desk of 92-Degree Coffee and Yuzu Tea at Dawn",
            ending: "Four cups of 92-degree pour-over coffee, sweet tarts saved beside the warm light, and a quiet mug of yuzu tea meet on Doha's untangled desk—turning a tense dawn session into shared rest.",
            members: [
              { key: "Taehyuk", name: "Taehyuk", role: "Leader · Main Vocal" },
              { key: "Kyle", name: "Kyle", role: "Visual Center" },
              { key: "Jayden", name: "Jayden", role: "Main Rapper · Performer" },
              { key: "Doha", name: "Doha", role: "Lead Vocal · Producer" }
            ],
            episodes: [
              {
                num: "1",
                title: "Episode 1 · Studio Before the Final Take",
                situation: "In the quiet tension before dawn's final vocal recording, each of the four members prepares his corner of the room in his own calm way.",
                lines: [
                  {
                    memberKey: "Taehyuk",
                    action: "Folds his cuffs neatly and checks both the coffee grind and the 92-degree kettle beside the studio counter.",
                    dialogue: "Our breathing is a little too fast. Let's take it slowly. I'll see to the coffee first."
                  },
                  {
                    memberKey: "Kyle",
                    action: "Watches the water-drop shadows on a clear glass, then sets a small box of sweet tarts by the edge of the table.",
                    dialogue: "This light is lovely. No need to rush—shall we share something sweet once we finish?"
                  },
                  {
                    memberKey: "Jayden",
                    action: "Drills a razor-sharp 0.1-second beat cut in front of the mirror while sparing a quick glance at the jar of yuzu tea on the shelf.",
                    dialogue: "Off by 0.1 seconds. Running it again. Enough talk—right now."
                  },
                  {
                    memberKey: "Doha",
                    action: "Adjusts his glasses and patiently untangles every knotted cable beneath the desk.",
                    dialogue: "To keep it simple, there's just one goal left. Let's nail this final line and get some rest. You've all worked hard."
                  }
                ]
              },
              {
                num: "2",
                title: "Episode 2 · After the Recording Light Goes Out",
                situation: "Once the final line lands cleanly and the recording light dims, each quiet gesture finds its place side by side on Doha's neat desk.",
                lines: [
                  {
                    memberKey: "Taehyuk",
                    action: "Pours slow 92-degree hand-drip coffee into four cups and places them at the center of the desk.",
                    dialogue: "We'll stop here for tonight. Have a sip while the aroma is still warm. Well done, everyone."
                  },
                  {
                    memberKey: "Kyle",
                    action: "Plates the sweet tarts beside the glowing coffee cups, his eyes brightening in the warm light.",
                    dialogue: "Shall we start with the sweet tarts? Your smiling faces look even lovelier than the light on that glass earlier."
                  },
                  {
                    memberKey: "Jayden",
                    action: "Flips off the recording switch, stirs a steaming mug of yuzu tea, and sets it silently on Doha's desk.",
                    dialogue: "Light's out. Recording's done. Drink the yuzu tea before it cools."
                  },
                  {
                    memberKey: "Doha",
                    action: "Smiles warmly behind his glasses at the yuzu tea, coffee, and tarts arranged across his tidy desk.",
                    dialogue: "To sum it up, looking out for each other was the best part of tonight. Both the cables and the tension are untangled now. Thank you, truly."
                  }
                ]
              }
            ]
          }
        ]
      }
    : {
        eyebrow: "2화 완결 연작",
        title: "리벳과 녹틴의 두 장면 이야기",
        lead: "같은 공간에 모인 네 멤버가 각자의 방식으로 밤을 채웁니다. 네 사람의 대사를 모두 따라가거나, 한 멤버의 시선을 골라 1화부터 2화 결말까지 이어 읽어 보세요.",
        fictionNotice: "멤버별 성격과 말투를 바탕으로 구성한 가상의 짧은 이야기이며, 실제 일화가 아닙니다.",
        followLink: "공식 채널과 아티스트 소식 보러 가기",
        labels: {
          group: "그룹",
          episode: "장면",
          member: "시선",
          controlsNav: "이야기 시선 및 장면 선택",
          flowNav: "이야기 이어 읽기"
        },
        memberHint: "궁금한 멤버를 고르면 그 시선만 따라 읽고, 1·2화 함께 보기로 두 장면을 나란히 볼 수 있어요.",
        badgeComplete: "2화 완결",
        statusEpisode1: "1화 읽는 중",
        statusEpisode2: "2화(완결) 읽는 중",
        statusBoth: "1·2화 이어 읽는 중",
        statusAllMembers: "멤버 전체 대사를 보고 있습니다",
        statusOneMember: function (name) {
          return name + "의 시선을 따라가고 있습니다";
        },
        btnAllMembers: "멤버 전체",
        btnEp1: "1화",
        btnEp2: "2화",
        btnBothEps: "1·2화 함께 보기",
        followInline: function (name) {
          return name + " 시선으로 보기";
        },
        followArcInline: function (name) {
          return name + "의 1·2화 이어 보기";
        },
        nextEpAll: "2화 · 다음 장면 이어 읽기",
        nextEpMember: function (name) {
          return name + "의 시선으로 2화 결말 보기";
        },
        viewMemberBoth: function (name) {
          return name + "의 1·2화 나란히 보기";
        },
        viewAllBoth: "1·2화 한눈에 보기",
        backToEp1: "1화 장면 다시 보기",
        peerPromptEp1: "같은 1화 상황, 동료의 시선으로 보기",
        peerPromptEp2: "같은 2화 결말, 동료의 시선으로 보기",
        peerPromptBoth: "동료의 시선으로 1·2화 이어 보기",
        peerBtn: function (name) {
          return name + "의 반응";
        },
        showAllBtn: "네 멤버 대사 모두 보기",
        switchGroupBtn: function (otherGroupName) {
          return otherGroupName + " 이야기 이어 읽기";
        },
        restartBtn: "처음부터 다시 읽기",
        endingHeading: "2화 결말 · 남겨진 온기",
        copyBtn: "인상 깊은 장면 복사",
        groups: [
          {
            id: "rivet",
            name: "리벳",
            seriesTitle: "비 오는 합주실 문 앞에 모인 작은 온기",
            ending: "앰프 옆에 챙겨 둔 핫팩과 목캔디, 미리 터 둔 복도와 어깨 위의 겉옷, 다 함께 나누는 따끈한 어묵탕, 그리고 빗소리 속에 담긴 짧은 미소까지—네 사람이 각자 꺼내 놓은 작은 배려가 비 오는 밤의 첫 장면을 따뜻하게 완성합니다.",
            members: [
              { key: "Karin", name: "카린", role: "리더 · 비주얼 · 퍼포머" },
              { key: "Rea", name: "레아", role: "메인보컬 · 센터" },
              { key: "Rui", name: "루이", role: "메인래퍼 · 메인댄서" },
              { key: "Yunseul", name: "윤슬", role: "비주얼 · 리드보컬" }
            ],
            episodes: [
              {
                num: "1",
                title: "1화 · 비 오는 밤의 연습실",
                situation: "소나기가 쏟아지는 밤, 새 릴스 촬영을 앞두고 연습실에 모인 네 멤버가 각자 작은 물건과 이야기를 꺼내 놓습니다.",
                lines: [
                  {
                    memberKey: "Karin",
                    action: "가방에서 종류별 목캔디와 핫팩을 꺼내 앰프 옆에 반듯하게 줄지어 놓는다.",
                    dialogue: "그건 됐고, 핵심만 가죠. 다들 목부터 챙기고 잠시 뒤에 릴스 한 번만 더 찍어요."
                  },
                  {
                    memberKey: "Rea",
                    action: "기타 줄을 가볍게 튕기며 창밖 빗줄기를 바라보다가 배를 톡톡 두드린다.",
                    dialogue: "에이, 이렇게 비 오는 밤엔 따끈한 국물 야식부터 정해 둬야 소리도 제대로 가죠!"
                  },
                  {
                    memberKey: "Rui",
                    action: "팔짱을 풀고 자기 겉옷을 문 옆 의자에 걸어 둔 뒤, 복도 통로의 장비 가방을 벽 쪽으로 치운다.",
                    dialogue: "됐어, 내가 할게. 복도 길 터 뒀고 겉옷은 여기 둘게."
                  },
                  {
                    memberKey: "Yunseul",
                    action: "옛날 코미디 짤 스티커가 붙은 바이닐 봉투를 흔들며 현관 문턱에서 눈을 반짝인다.",
                    dialogue: "잠깐만요! 이 코미디 짤 표정으로 릴스 시작하면 진짜 웃기겠다! 아 맞다, 현관에서 빗소리도 같이 넣을까요?"
                  }
                ]
              },
              {
                num: "2",
                title: "2화 · 처마 밑 뜻밖의 손님",
                situation: "잠시 뒤 현관문을 열자 심부름을 다녀온 스태프가 비에 젖어 서 있고, 처마 밑에는 견주와 함께 비를 피하는 작은 강아지가 웅크리고 있습니다.",
                lines: [
                  {
                    memberKey: "Karin",
                    action: "윤슬이 들이민 코미디 짤 스티커에 입꼬리가 살짝 올라가더니, 아까 꺼내 둔 핫팩과 목캔디를 스태프 손에 꼭 쥐여 준다.",
                    dialogue: "웃는 건 됐고, 손부터 녹이죠. 따끈한 야식 먹고 오늘 일정 마무리합니다."
                  },
                  {
                    memberKey: "Rea",
                    action: "처마 밑 작은 강아지를 보자 목소리가 반 옥타브 올라가며 견주와 스태프에게 활짝 웃어 보인다.",
                    dialogue: "어머, 아가 비 맞았잖아요! 에이, 오늘은 스태프분들까지 다 같이 따끈한 어묵탕으로 제대로 가죠!"
                  },
                  {
                    memberKey: "Rui",
                    action: "아까 의자에 두었던 겉옷을 비 맞은 스태프 어깨에 말없이 걸쳐 주고, 넓혀 둔 복도 쪽으로 문을 잡아 준다.",
                    dialogue: "오, 길 안 막히네. 겉옷 걸치고 그냥 들어가자."
                  },
                  {
                    memberKey: "Yunseul",
                    action: "바이닐 봉투를 품에 꼭 안은 채 빗소리와 카린의 짧은 미소를 휴대폰 카메라로 놓치지 않고 담는다.",
                    dialogue: "아 맞다! 방금 언니 웃은 거랑 빗소리를 합치면 릴스 첫 장면이 진짜 따뜻하겠어요! 이거 완전 킬링 훅 맞죠?"
                  }
                ]
              }
            ]
          },
          {
            id: "noctin",
            name: "녹틴",
            seriesTitle: "새벽 작업실, 92도 커피와 유자차가 모인 책상",
            ending: "92도로 천천히 내린 커피 네 잔, 유리잔 빛 곁에 아껴 둔 달콤한 타르트, 말없이 건넨 따뜻한 유자차 한 잔이 꼬인 선을 모두 풀어낸 도하의 책상 위에 나란히 모이며 긴 새벽이 고요한 휴식으로 바뀝니다.",
            members: [
              { key: "Taehyuk", name: "태혁", role: "리더 · 메인보컬" },
              { key: "Kyle", name: "카일", role: "비주얼 센터" },
              { key: "Jayden", name: "제이든", role: "메인래퍼 · 퍼포머" },
              { key: "Doha", name: "도하", role: "리드보컬 · 프로듀서" }
            ],
            episodes: [
              {
                num: "1",
                title: "1화 · 마감 직전의 새벽 작업실",
                situation: "마지막 녹음을 앞둔 새벽, 작업실 공기가 팽팽하게 가라앉은 가운데 네 멤버가 조용히 자기 몫을 준비합니다.",
                lines: [
                  {
                    memberKey: "Taehyuk",
                    action: "소매를 단정히 접고 원두 분쇄도와 92도 물 온도를 맞추며 주전자에 손을 얹는다.",
                    dialogue: "숨이 조금 빠릅니다. 천천히 가죠. 제가 커피 먼저 보겠습니다."
                  },
                  {
                    memberKey: "Kyle",
                    action: "유리잔에 맺힌 물방울 그림자를 가만히 바라보다가 달콤한 미니 타르트 상자를 테이블 옆에 내려놓는다.",
                    dialogue: "이 빛 참 좋네요. 서두르지 않아도 돼요. 녹음 끝나고 단 거 조금 나눌까요?"
                  },
                  {
                    memberKey: "Jayden",
                    action: "거울 앞에서 0.1초 박자를 칼같이 끊어 맞춰 보며 선반 위 유자차 병을 슬쩍 확인한다.",
                    dialogue: "박자 0.1초 흔들렸어요. 다시 갈게요. 됐고, 지금 바로 해요."
                  },
                  {
                    memberKey: "Doha",
                    action: "안경을 고쳐 쓰며 책상 아래 복잡하게 꼬인 케이블을 하나씩 가지런히 풀어 정리한다.",
                    dialogue: "먼저 정리하면, 핵심은 하나예요. 마지막 소절만 맞추고 쉬죠. 여기까지도 정말 수고 많았어요."
                  }
                ]
              },
              {
                num: "2",
                title: "2화 · 녹음 불이 꺼진 뒤의 선물",
                situation: "마지막 소절이 깔끔하게 끝나고 부스 불이 부드럽게 내려앉자, 각자 준비해 둔 작은 마음들이 도하의 책상 위에 나란히 모입니다.",
                lines: [
                  {
                    memberKey: "Taehyuk",
                    action: "92도 물로 천천히 내린 핸드드립 커피를 네 잔에 고루 따라 책상 가운데에 놓는다.",
                    dialogue: "오늘 밤은 여기까지 합니다. 향이 식기 전에 한 모금씩 들죠. 다들 잘 버텨 주었습니다."
                  },
                  {
                    memberKey: "Kyle",
                    action: "아까 챙겨 둔 타르트를 접시에 나누어 담으며, 커피 잔 옆으로 번진 따뜻한 빛을 보고 눈을 반짝인다.",
                    dialogue: "자, 달콤한 타르트부터 드실래요? 아까 유리잔에 맺혔던 빛보다 지금 웃는 얼굴이 더 좋네요."
                  },
                  {
                    memberKey: "Jayden",
                    action: "녹음 스위치를 내리자마자 따뜻한 유자차를 한 잔 타서 도하의 책상 위에 말없이 올려둔다.",
                    dialogue: "불 껐어요. 녹음 끝났어요. 유자차 식기 전에 마셔요."
                  },
                  {
                    memberKey: "Doha",
                    action: "말끔히 정리된 책상 위 유자차와 커피, 타르트를 바라보며 안경 너머로 환하게 웃는다.",
                    dialogue: "먼저 정리하면, 오늘 밤 제일 잘한 건 서로 챙긴 거예요. 꼬인 줄도 피로도 다 풀렸네요. 정말 수고했어요."
                  }
                ]
              }
            ]
          }
        ]
      };

  function isSafeSamePageSrc(src) {
    if (!src) return false;
    if (src.indexOf("//") === 0) return false;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(src)) {
      if (/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[a-zA-Z0-9+/=]+$/i.test(src)) {
        return true;
      }
      try {
        const parsed = new URL(src);
        if (
          (parsed.protocol === "http:" || parsed.protocol === "https:") &&
          window.location &&
          parsed.origin === window.location.origin
        ) {
          return true;
        }
      } catch (_err) {
        return false;
      }
      return false;
    }
    return true;
  }

  function collectSectionPortraits(groupId, count) {
    const urls = new Array(count).fill("");
    const sec = document.querySelector("section#" + groupId);
    if (!sec) return urls;

    const figures = sec.querySelectorAll("figure");
    let filled = 0;
    for (let i = 0; i < figures.length && filled < count; i += 1) {
      const img = figures[i].querySelector("img");
      if (!img) continue;
      const raw = (img.getAttribute("src") || "").trim();
      if (isSafeSamePageSrc(raw)) {
        urls[filled] = raw;
      }
      filled += 1;
    }

    if (filled === 0) {
      const fallbackImgs = sec.querySelectorAll("figure img");
      for (let j = 0; j < fallbackImgs.length && j < count; j += 1) {
        const rawFallback = (fallbackImgs[j].getAttribute("src") || "").trim();
        if (isSafeSamePageSrc(rawFallback)) {
          urls[j] = rawFallback;
        }
      }
    }
    return urls;
  }

  const portraitsByGroup = {
    rivet: collectSectionPortraits("rivet", 4),
    noctin: collectSectionPortraits("noctin", 4)
  };

  const state = {
    group: "rivet",
    episode: "1",
    member: null
  };

  function getGroupData(groupId) {
    return COPY.groups[0].id === groupId ? COPY.groups[0] : COPY.groups[1];
  }

  function getOtherGroupData(groupId) {
    return COPY.groups[0].id === groupId ? COPY.groups[1] : COPY.groups[0];
  }

  function getMemberInfo(groupData, memberKey) {
    for (let i = 0; i < groupData.members.length; i += 1) {
      if (groupData.members[i].key === memberKey) {
        return { info: groupData.members[i], index: i };
      }
    }
    return null;
  }

  function setPressed(buttonEl, pressed) {
    buttonEl.setAttribute("aria-pressed", pressed ? "true" : "false");
    buttonEl.classList.toggle("sf-alt", !pressed);
  }

  function buildExcerptText(groupData) {
    const linesOut = [];
    const activeMember = state.member ? getMemberInfo(groupData, state.member) : null;
    linesOut.push("[" + groupData.name + "] " + groupData.seriesTitle);

    const epsToInclude =
      state.episode === "all"
        ? groupData.episodes
        : [state.episode === "2" ? groupData.episodes[1] : groupData.episodes[0]];

    for (let e = 0; e < epsToInclude.length; e += 1) {
      const ep = epsToInclude[e];
      if (activeMember) {
        for (let l = 0; l < ep.lines.length; l += 1) {
          if (ep.lines[l].memberKey === activeMember.info.key) {
            linesOut.push(
              ep.title + " · " + activeMember.info.name + ': \u201C' + ep.lines[l].dialogue + "\u201D"
            );
          }
        }
      } else {
        linesOut.push(ep.title + " — " + ep.situation);
        for (let m = 0; m < ep.lines.length; m += 1) {
          const memberMatch = getMemberInfo(groupData, ep.lines[m].memberKey);
          const speakerName = memberMatch ? memberMatch.info.name : ep.lines[m].memberKey;
          linesOut.push(speakerName + ': \u201C' + ep.lines[m].dialogue + "\u201D");
        }
      }
    }

    if (state.episode === "2" || state.episode === "all") {
      linesOut.push(groupData.ending);
    }
    return linesOut.join("\n");
  }

  root.classList.add("sfa-root");

  const head = el("header", "sfa-head");
  head.appendChild(el("p", "sf-eyebrow", COPY.eyebrow));
  head.appendChild(el("h2", "sf-title", COPY.title));
  head.appendChild(el("p", "sf-lead", COPY.lead));
  root.appendChild(head);

  const controlsPanel = el("div", "sf-panel sfa-controls");
  controlsPanel.setAttribute("role", "region");
  controlsPanel.setAttribute("aria-label", COPY.labels.controlsNav);

  const ctrlGrid = el("div", "sfa-ctrl-grid");

  const groupBlock = el("div", "sfa-ctrl-block");
  const groupLabel = el("span", "sfa-ctrl-label", COPY.labels.group);
  groupLabel.id = "sfa-lbl-group";
  const groupRow = el("div", "sf-row");
  groupRow.setAttribute("role", "group");
  groupRow.setAttribute("aria-labelledby", "sfa-lbl-group");

  const groupButtons = {};
  for (let g = 0; g < COPY.groups.length; g += 1) {
    const grp = COPY.groups[g];
    const gBtn = btn(
      grp.name,
      function () {
        if (state.group === grp.id) return;
        state.group = grp.id;
        state.episode = "1";
        state.member = null;
        render(false);
      },
      "sf-btn sf-alt"
    );
    gBtn.setAttribute("data-group", grp.id);
    groupButtons[grp.id] = gBtn;
    groupRow.appendChild(gBtn);
  }
  groupBlock.appendChild(groupLabel);
  groupBlock.appendChild(groupRow);
  ctrlGrid.appendChild(groupBlock);

  const epBlock = el("div", "sfa-ctrl-block");
  const epLabel = el("span", "sfa-ctrl-label", COPY.labels.episode);
  epLabel.id = "sfa-lbl-ep";
  const epRow = el("div", "sf-row");
  epRow.setAttribute("role", "group");
  epRow.setAttribute("aria-labelledby", "sfa-lbl-ep");

  const ep1Btn = btn(
    COPY.btnEp1,
    function () {
      if (state.episode === "1") return;
      state.episode = "1";
      render(false);
    },
    "sf-btn"
  );
  ep1Btn.setAttribute("data-episode", "1");

  const ep2Btn = btn(
    COPY.btnEp2,
    function () {
      if (state.episode === "2") return;
      state.episode = "2";
      render(false);
    },
    "sf-btn sf-alt"
  );
  ep2Btn.setAttribute("data-episode", "2");

  const epBothBtn = btn(
    COPY.btnBothEps,
    function () {
      if (state.episode === "all") return;
      state.episode = "all";
      render(false);
    },
    "sf-btn sf-alt"
  );
  epBothBtn.setAttribute("data-arc", "full");

  epRow.appendChild(ep1Btn);
  epRow.appendChild(ep2Btn);
  epRow.appendChild(epBothBtn);
  epBlock.appendChild(epLabel);
  epBlock.appendChild(epRow);
  ctrlGrid.appendChild(epBlock);

  const memberBlock = el("div", "sfa-ctrl-block sfa-ctrl-wide");
  const memberHead = el("div", "sfa-ctrl-head");
  const memberLabel = el("span", "sfa-ctrl-label", COPY.labels.member);
  memberLabel.id = "sfa-lbl-member";
  const memberHint = el("span", "sf-note sfa-ctrl-hint", COPY.memberHint);
  memberHead.appendChild(memberLabel);
  memberHead.appendChild(memberHint);

  const memberRow = el("div", "sf-row");
  memberRow.setAttribute("role", "group");
  memberRow.setAttribute("aria-labelledby", "sfa-lbl-member");

  const allMembersBtn = btn(
    COPY.btnAllMembers,
    function () {
      if (state.member === null) return;
      state.member = null;
      render(false);
    },
    "sf-btn"
  );
  allMembersBtn.setAttribute("data-scope", "all");
  memberRow.appendChild(allMembersBtn);

  const memberButtons = [];
  for (let mIdx = 0; mIdx < 4; mIdx += 1) {
    const mBtn = btn(
      "",
      function (ev) {
        const targetEl = ev.currentTarget;
        const key = targetEl.getAttribute("data-member");
        if (!key) return;
        state.member = state.member === key ? null : key;
        render(false);
      },
      "sf-btn sf-alt"
    );
    memberButtons.push(mBtn);
    memberRow.appendChild(mBtn);
  }

  memberBlock.appendChild(memberHead);
  memberBlock.appendChild(memberRow);
  ctrlGrid.appendChild(memberBlock);
  controlsPanel.appendChild(ctrlGrid);

  const statusBar = el("div", "sfa-status-bar");
  statusBar.setAttribute("role", "status");
  statusBar.setAttribute("aria-live", "polite");
  statusBar.setAttribute("aria-atomic", "true");
  const statusBadge = el("span", "sfa-badge", COPY.badgeComplete);
  const statusText = el("span", "sfa-status-text");
  statusBar.appendChild(statusBadge);
  statusBar.appendChild(statusText);
  controlsPanel.appendChild(statusBar);

  root.appendChild(controlsPanel);

  const stagePanel = el("div", "sf-panel sfa-stage");
  root.appendChild(stagePanel);

  const footPanel = el("footer", "sf-panel sfa-foot");
  footPanel.appendChild(el("p", "sf-note sfa-fiction", COPY.fictionNotice));
  const hubWrap = el("p", "sfa-hub-wrap");
  const hubLink = el("a", "sf-link", COPY.followLink);
  hubLink.setAttribute("href", "#follow-hub");
  hubWrap.appendChild(hubLink);
  footPanel.appendChild(hubWrap);
  root.appendChild(footPanel);

  if (typeof feedback === "function") {
    const fbNode = feedback("artist");
    if (fbNode) {
      root.appendChild(fbNode);
    }
  }

  function createPortraitNode(src) {
    if (!src) return null;
    const frame = el("span", "sfa-avatar");
    frame.setAttribute("aria-hidden", "true");
    const img = document.createElement("img");
    img.className = "sfa-avatar-img";
    img.src = src;
    img.alt = "";
    img.width = 44;
    img.height = 44;
    img.loading = "lazy";
    img.decoding = "async";
    img.addEventListener("error", function () {
      frame.hidden = true;
    });
    frame.appendChild(img);
    return frame;
  }

  function renderEpisodeArticle(groupData, epData, portraits) {
    const article = el("article", "sfa-ep-card");
    const epHead = el("header", "sfa-ep-head");
    epHead.appendChild(el("h4", "sfa-ep-title", epData.title));
    epHead.appendChild(el("p", "sfa-situation", epData.situation));
    article.appendChild(epHead);

    const list = el("ul", "sfa-lines");
    for (let i = 0; i < epData.lines.length; i += 1) {
      const line = epData.lines[i];
      if (state.member && line.memberKey !== state.member) continue;

      const memberRecord = getMemberInfo(groupData, line.memberKey);
      const memberName = memberRecord ? memberRecord.info.name : line.memberKey;
      const memberRole = memberRecord ? memberRecord.info.role : "";
      const portraitSrc = memberRecord ? portraits[memberRecord.index] : "";

      const item = el(
        "li",
        state.member ? "sfa-line sfa-line-focused" : "sfa-line"
      );

      const speaker = el("div", "sfa-speaker");
      const avatarNode = createPortraitNode(portraitSrc);
      if (avatarNode) {
        speaker.appendChild(avatarNode);
      }
      const meta = el("div", "sfa-speaker-meta");
      meta.appendChild(el("strong", "sfa-name", memberName));
      if (memberRole) {
        meta.appendChild(el("span", "sf-note sfa-role", memberRole));
      }
      speaker.appendChild(meta);
      item.appendChild(speaker);

      const script = el("div", "sfa-script");
      script.appendChild(el("p", "sfa-action", line.action));
      script.appendChild(
        el("p", "sfa-dialogue", "\u201C" + line.dialogue + "\u201D")
      );

      if (!state.member) {
        const inlineWrap = el("div", "sfa-inline-act");
        const isFinaleView = state.episode === "2";
        const inlineLabel = isFinaleView
          ? COPY.followArcInline(memberName)
          : COPY.followInline(memberName);
        const focusBtn = btn(
          inlineLabel,
          function () {
            state.member = line.memberKey;
            if (isFinaleView) {
              state.episode = "all";
            }
            render(true);
          },
          "sf-btn sf-alt sfa-mini-btn"
        );
        inlineWrap.appendChild(focusBtn);
        script.appendChild(inlineWrap);
      }

      item.appendChild(script);
      list.appendChild(item);
    }

    article.appendChild(list);
    return article;
  }

  function render(moveFocusToStage) {
    const groupData = getGroupData(state.group);
    const otherGroup = getOtherGroupData(state.group);
    const portraits = portraitsByGroup[state.group] || ["", "", "", ""];

    setPressed(groupButtons.rivet, state.group === "rivet");
    setPressed(groupButtons.noctin, state.group === "noctin");

    setPressed(ep1Btn, state.episode === "1");
    setPressed(ep2Btn, state.episode === "2");
    setPressed(epBothBtn, state.episode === "all");

    setPressed(allMembersBtn, state.member === null);
    for (let i = 0; i < groupData.members.length; i += 1) {
      const mem = groupData.members[i];
      const mBtn = memberButtons[i];
      mBtn.textContent = mem.name;
      mBtn.setAttribute("data-member", mem.key);
      setPressed(mBtn, state.member === mem.key);
    }

    const activeMemberObj = state.member
      ? getMemberInfo(groupData, state.member)
      : null;
    const epStatus =
      state.episode === "1"
        ? COPY.statusEpisode1
        : state.episode === "2"
        ? COPY.statusEpisode2
        : COPY.statusBoth;
    const memberStatus = activeMemberObj
      ? COPY.statusOneMember(activeMemberObj.info.name)
      : COPY.statusAllMembers;
    statusText.textContent =
      groupData.name + " · " + epStatus + " · " + memberStatus;

    const hadFocusInStage = stagePanel.contains(document.activeElement);
    while (stagePanel.firstChild) {
      stagePanel.removeChild(stagePanel.firstChild);
    }

    const seriesHead = el("div", "sfa-series-head");
    seriesHead.appendChild(el("p", "sf-eyebrow", groupData.name));
    const seriesTitle = el("h3", "sf-sub sfa-series-title", groupData.seriesTitle);
    seriesTitle.setAttribute("tabindex", "-1");
    seriesHead.appendChild(seriesTitle);
    stagePanel.appendChild(seriesHead);

    const sideBySide = state.episode === "all" && Boolean(activeMemberObj);
    const episodesWrap = el(
      "div",
      sideBySide ? "sf-grid sfa-episodes sfa-episodes-split" : "sfa-episodes"
    );

    if (state.episode === "1" || state.episode === "all") {
      episodesWrap.appendChild(
        renderEpisodeArticle(groupData, groupData.episodes[0], portraits)
      );
    }
    if (state.episode === "2" || state.episode === "all") {
      episodesWrap.appendChild(
        renderEpisodeArticle(groupData, groupData.episodes[1], portraits)
      );
    }
    stagePanel.appendChild(episodesWrap);

    const reachedFinale = state.episode === "2" || state.episode === "all";
    if (reachedFinale) {
      const endingBox = el("div", "sf-result sfa-ending");
      endingBox.appendChild(el("strong", "sfa-ending-title", COPY.endingHeading));
      endingBox.appendChild(el("p", "sfa-ending-text", groupData.ending));

      if (typeof copy === "function") {
        const copyWrap = el("div", "sfa-copy-wrap");
        const copyTrigger = btn(
          COPY.copyBtn,
          function () {
            copy(buildExcerptText(groupData), copyWrap);
          },
          "sf-btn sf-alt sfa-mini-btn"
        );
        copyWrap.appendChild(copyTrigger);
        endingBox.appendChild(copyWrap);
      }

      stagePanel.appendChild(endingBox);
    }

    const flowNav = el("nav", "sfa-flow");
    flowNav.setAttribute("aria-label", COPY.labels.flowNav);

    if (activeMemberObj) {
      const peerBox = el("div", "sfa-peer-box");
      const peerPromptText =
        state.episode === "1"
          ? COPY.peerPromptEp1
          : state.episode === "2"
          ? COPY.peerPromptEp2
          : COPY.peerPromptBoth;
      peerBox.appendChild(el("p", "sf-note sfa-peer-label", peerPromptText));

      const peerRow = el("div", "sf-row");
      for (let p = 0; p < groupData.members.length; p += 1) {
        const peer = groupData.members[p];
        if (peer.key === activeMemberObj.info.key) continue;
        const pBtn = btn(
          COPY.peerBtn(peer.name),
          function () {
            state.member = peer.key;
            render(true);
          },
          "sf-btn sf-alt"
        );
        peerRow.appendChild(pBtn);
      }
      const viewAllPeersBtn = btn(
        COPY.showAllBtn,
        function () {
          state.member = null;
          render(true);
        },
        "sf-btn sf-alt"
      );
      peerRow.appendChild(viewAllPeersBtn);
      peerBox.appendChild(peerRow);
      flowNav.appendChild(peerBox);
    }

    const nextRow = el("div", "sf-row sfa-next-row");

    if (state.episode === "1" && activeMemberObj) {
      nextRow.appendChild(
        btn(
          COPY.nextEpMember(activeMemberObj.info.name),
          function () {
            state.episode = "2";
            render(true);
          },
          "sf-btn"
        )
      );
      nextRow.appendChild(
        btn(
          COPY.viewMemberBoth(activeMemberObj.info.name),
          function () {
            state.episode = "all";
            render(true);
          },
          "sf-btn sf-alt"
        )
      );
    } else if (state.episode === "1" && !activeMemberObj) {
      nextRow.appendChild(
        btn(
          COPY.nextEpAll,
          function () {
            state.episode = "2";
            render(true);
          },
          "sf-btn"
        )
      );
      nextRow.appendChild(
        btn(
          COPY.viewAllBoth,
          function () {
            state.episode = "all";
            render(true);
          },
          "sf-btn sf-alt"
        )
      );
    } else if (state.episode === "2" && activeMemberObj) {
      nextRow.appendChild(
        btn(
          COPY.viewMemberBoth(activeMemberObj.info.name),
          function () {
            state.episode = "all";
            render(true);
          },
          "sf-btn"
        )
      );
      nextRow.appendChild(
        btn(
          COPY.backToEp1,
          function () {
            state.episode = "1";
            render(true);
          },
          "sf-btn sf-alt"
        )
      );
    } else if (state.episode === "2" && !activeMemberObj) {
      nextRow.appendChild(
        btn(
          COPY.viewAllBoth,
          function () {
            state.episode = "all";
            render(true);
          },
          "sf-btn sf-alt"
        )
      );
    }

    const switchTeamClass =
      (state.episode === "2" && !activeMemberObj) || state.episode === "all"
        ? "sf-btn"
        : "sf-btn sf-alt";

    nextRow.appendChild(
      btn(
        COPY.switchGroupBtn(otherGroup.name),
        function () {
          state.group = otherGroup.id;
          state.episode = "1";
          state.member = null;
          render(true);
        },
        switchTeamClass
      )
    );

    if (state.episode !== "1" || activeMemberObj) {
      nextRow.appendChild(
        btn(
          COPY.restartBtn,
          function () {
            state.episode = "1";
            state.member = null;
            render(true);
          },
          "sf-btn sf-alt"
        )
      );
    }

    flowNav.appendChild(nextRow);
    stagePanel.appendChild(flowNav);

    if (moveFocusToStage || hadFocusInStage) {
      try {
        seriesTitle.focus();
      } catch (_err) {
        /* ignore focus exception */
      }
    }
  }

  render(false);
})();
