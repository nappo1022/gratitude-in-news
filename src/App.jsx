import { useState, useEffect } from "react";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  onSnapshot,
  doc,
  updateDoc,
  increment,
  query,
  orderBy,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBqP99mRC7CnD12OsuY3SRDL0fltJOLS_Q",
  authDomain: "gratitude-in-news.firebaseapp.com",
  projectId: "gratitude-in-news",
  storageBucket: "gratitude-in-news.firebasestorage.app",
  messagingSenderId: "130347404247",
  appId: "1:130347404247:web:f3b2418f7a72a9f2845992",
  measurementId: "G-9MH6V98PVN",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();

const PERSPECTIVE_TAGS = [
  "개인적 관점",
  "철학적 관점",
  "종교적 관점",
  "사회적 관점",
  "과학적 관점",
  "경제적 관점",
  "관점없음",
];
const CATEGORY_EMOJIS = {
  정치: "🏛️",
  경제: "💹",
  사회: "👥",
  문화: "🎭",
  과학: "🔬",
  환경: "🌿",
  국제: "🌍",
  스포츠: "⚽",
  건강: "💊",
  기술: "💻",
  기타: "📰",
};

function extractDomain(url) {
  try {
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return url;
  }
}

async function fetchArticleInfo(url) {
  const prompt = `다음 뉴스 기사 URL을 분석해서 기사 정보를 JSON으로 반환해주세요.
URL: ${url}
웹 검색을 사용해서 이 URL의 기사를 찾고, 아래 형식의 JSON만 반환하세요. 다른 텍스트는 절대 포함하지 마세요.
{
  "title": "기사 제목 (한국어로)",
  "summary": "기사 내용을 2~3문장으로 요약 (한국어로)",
  "category": "정치/경제/사회/문화/과학/환경/국제/스포츠/건강/기술/기타 중 하나",
  "date": "YYYY.MM.DD 형식의 날짜 (모르면 오늘 날짜)"
}`;
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      tools: [{ type: "web_search_20250305", name: "web_search" }],
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const data = await response.json();
  const text = data.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  return JSON.parse(text.replace(/```json|```/g, "").trim());
}

export default function GratitudeApp() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [newsList, setNewsList] = useState([]);
  const [selectedNews, setSelectedNews] = useState(null);
  const [comments, setComments] = useState([]);
  const [sortBy, setSortBy] = useState("likes");
  const [perspective, setPerspective] = useState("개인적 관점");
  const [newText, setNewText] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [replyPerspective, setReplyPerspective] = useState("개인적 관점");
  const [showAddNews, setShowAddNews] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [manualTitle, setManualTitle] = useState("");
  const [manualSummary, setManualSummary] = useState("");
  const [manualCategory, setManualCategory] = useState("기타");
  const [manualDate, setManualDate] = useState("");
  const [fetchStep, setFetchStep] = useState("input");

  // 인증 상태 감지
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  // 뉴스 목록 실시간 구독
  useEffect(() => {
    const q = query(collection(db, "news"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setNewsList(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return unsub;
  }, []);

  // 댓글 실시간 구독
  useEffect(() => {
    if (!selectedNews) return;
    const q = query(
      collection(db, "news", selectedNews.id, "comments"),
      orderBy("createdAt", "desc"),
    );
    const unsub = onSnapshot(q, (snap) => {
      setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return unsub;
  }, [selectedNews]);

  async function handleGoogleLogin() {
    try {
      await signInWithPopup(auth, provider);
    } catch (e) {
      console.error(e);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setSelectedNews(null);
  }

  async function handleFetchUrl() {
    if (!urlInput.trim()) return;
    setIsFetching(true);
    setFetchError("");
    try {
      const info = await fetchArticleInfo(urlInput.trim());
      setManualTitle(info.title || "");
      setManualSummary(info.summary || "");
      setManualCategory(info.category || "기타");
      setManualDate(info.date || "");
      setFetchStep("edit");
    } catch {
      setFetchError("기사 정보를 불러오지 못했어요. 직접 입력해주세요.");
      const now = new Date();
      setManualDate(
        `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`,
      );
      setFetchStep("edit");
    } finally {
      setIsFetching(false);
    }
  }

  async function handleAddNews() {
    if (!manualTitle.trim()) return;
    await addDoc(collection(db, "news"), {
      category: manualCategory,
      title: manualTitle,
      summary: manualSummary,
      url: urlInput,
      date: manualDate,
      addedBy: user.displayName || user.email,
      addedByPhoto: user.photoURL || "",
      createdAt: serverTimestamp(),
    });
    setShowAddNews(false);
    setUrlInput("");
    setManualTitle("");
    setManualSummary("");
    setManualCategory("기타");
    setFetchStep("input");
    setFetchError("");
  }

  async function addComment() {
    if (!newText.trim()) return;
    await addDoc(collection(db, "news", selectedNews.id, "comments"), {
      author: user.displayName || user.email,
      authorPhoto: user.photoURL || "",
      perspective,
      text: newText,
      likes: 0,
      likedBy: [],
      createdAt: serverTimestamp(),
    });
    setNewText("");
  }

  async function addReply(commentId) {
    if (!replyText.trim()) return;
    await addDoc(
      collection(db, "news", selectedNews.id, "comments", commentId, "replies"),
      {
        author: user.displayName || user.email,
        authorPhoto: user.photoURL || "",
        perspective: replyPerspective,
        text: replyText,
        createdAt: serverTimestamp(),
      },
    );
    setReplyText("");
    setReplyTo(null);
  }

  async function likeComment(commentId) {
    const ref = doc(db, "news", selectedNews.id, "comments", commentId);
    await updateDoc(ref, { likes: increment(1) });
  }

  function getFilteredByPeriod(list, period) {
    if (period === "recent") return list;
    const now = Date.now();
    const ms = {
      day: 86400000,
      week: 604800000,
      month: 2592000000,
      year: 31536000000,
    };
    if (!ms[period]) return list;
    return list.filter((c) => {
      const t = c.createdAt?.toMillis ? c.createdAt.toMillis() : 0;
      return now - t <= ms[period];
    });
  }

  const sorted = [...getFilteredByPeriod(comments, sortBy)].sort((a, b) => {
    if (sortBy === "recent") return 0;
    return (b.likes || 0) - (a.likes || 0);
  });

  const inputStyle = {
    width: "100%",
    border: "1px solid #f0e8dc",
    borderRadius: 10,
    padding: "9px 12px",
    fontSize: 13,
    color: "#2d1f0e",
    background: "#fdf6ee",
    boxSizing: "border-box",
    outline: "none",
  };
  const tagBtn = (active) => ({
    padding: "5px 12px",
    borderRadius: 20,
    border: `1.5px solid ${active ? "#c8976a" : "#f0e8dc"}`,
    background: active ? "#fff3e8" : "white",
    color: active ? "#c8976a" : "#9a7f65",
    fontSize: 12,
    fontWeight: active ? 700 : 400,
    cursor: "pointer",
  });

  // ───── 로딩 ─────
  if (authLoading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#fdf6ee",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "'Segoe UI', sans-serif",
        }}
      >
        <div style={{ textAlign: "center", color: "#c8976a", fontSize: 14 }}>
          🌿 불러오는 중...
        </div>
      </div>
    );
  }

  // ───── 로그인 화면 ─────
  if (!user) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#fdf6ee",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "'Segoe UI', 'Apple SD Gothic Neo', sans-serif",
          padding: 24,
        }}
      >
        <div
          style={{
            background: "white",
            borderRadius: 28,
            padding: "48px 32px",
            maxWidth: 380,
            width: "100%",
            textAlign: "center",
            boxShadow: "0 8px 40px rgba(180,140,100,0.13)",
            border: "1px solid #f0e8dc",
          }}
        >
          <div style={{ fontSize: 48, marginBottom: 16 }}>🌿</div>
          <div
            style={{
              fontSize: 11,
              letterSpacing: 3,
              color: "#c8976a",
              fontWeight: 700,
              textTransform: "uppercase",
              marginBottom: 10,
            }}
          >
            Gratitude News
          </div>
          <h1
            style={{
              fontSize: 22,
              fontWeight: 800,
              color: "#2d1f0e",
              margin: "0 0 10px",
              lineHeight: 1.4,
            }}
          >
            뉴스 속에서
            <br />
            감사를 찾다
          </h1>
          <p
            style={{
              fontSize: 13,
              color: "#9a7f65",
              lineHeight: 1.7,
              margin: "0 0 32px",
            }}
          >
            어떤 뉴스에서도 감사한 관점을 발견할 수 있어요.
            <br />
            구글 계정으로 로그인하고 감사를 나눠보세요.
          </p>
          <button
            onClick={handleGoogleLogin}
            style={{
              width: "100%",
              padding: "14px",
              background: "white",
              border: "1.5px solid #e2e8f0",
              borderRadius: 14,
              fontWeight: 700,
              fontSize: 15,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              color: "#2d1f0e",
              boxShadow: "0 2px 8px rgba(0,0,0,0.07)",
            }}
          >
            <svg width="20" height="20" viewBox="0 0 48 48">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            Google로 로그인
          </button>
        </div>
      </div>
    );
  }

  // ───── 뉴스 등록 화면 ─────
  if (showAddNews) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#fdf6ee",
          fontFamily: "'Segoe UI', 'Apple SD Gothic Neo', sans-serif",
        }}
      >
        <div
          style={{
            background: "white",
            borderBottom: "1px solid #f0e8dc",
            padding: "16px",
          }}
        >
          <div
            style={{
              maxWidth: 640,
              margin: "0 auto",
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <button
              onClick={() => {
                setShowAddNews(false);
                setFetchStep("input");
                setUrlInput("");
                setFetchError("");
              }}
              style={{
                background: "none",
                border: "none",
                color: "#c8976a",
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 700,
                padding: 0,
              }}
            >
              ← 취소
            </button>
            <span style={{ fontWeight: 800, color: "#2d1f0e", fontSize: 16 }}>
              뉴스 등록하기
            </span>
          </div>
        </div>
        <div style={{ maxWidth: 640, margin: "0 auto", padding: "20px 16px" }}>
          {fetchStep === "input" && (
            <div
              style={{
                background: "white",
                borderRadius: 20,
                padding: 20,
                border: "1px solid #f0e8dc",
              }}
            >
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  color: "#2d1f0e",
                  marginBottom: 6,
                }}
              >
                📎 기사 링크 붙여넣기
              </div>
              <div
                style={{
                  fontSize: 13,
                  color: "#9a7f65",
                  marginBottom: 16,
                  lineHeight: 1.6,
                }}
              >
                URL을 입력하면 AI가 제목과 요약을 자동으로 가져와요.
              </div>
              <input
                placeholder="https://news.naver.com/article/..."
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleFetchUrl()}
                style={{ ...inputStyle, marginBottom: 12, fontSize: 14 }}
              />
              <button
                onClick={handleFetchUrl}
                disabled={isFetching || !urlInput.trim()}
                style={{
                  width: "100%",
                  padding: "12px",
                  background: isFetching ? "#e0c9b0" : "#c8976a",
                  color: "white",
                  border: "none",
                  borderRadius: 12,
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: isFetching ? "not-allowed" : "pointer",
                }}
              >
                {isFetching
                  ? "🔍 AI가 기사 분석 중..."
                  : "기사 정보 자동 분석 →"}
              </button>
              {isFetching && (
                <div
                  style={{
                    marginTop: 14,
                    background: "#fff3e8",
                    borderRadius: 12,
                    padding: "12px 16px",
                    fontSize: 13,
                    color: "#c8976a",
                    textAlign: "center",
                  }}
                >
                  ✨ Claude가 기사를 읽고 제목과 요약을 정리하고 있어요...
                </div>
              )}
            </div>
          )}
          {fetchStep === "edit" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {fetchError ? (
                <div
                  style={{
                    background: "#fff3e8",
                    borderRadius: 12,
                    padding: "12px 16px",
                    fontSize: 13,
                    color: "#c8976a",
                    border: "1px solid #f5d8bb",
                  }}
                >
                  ⚠️ {fetchError}
                </div>
              ) : (
                <div
                  style={{
                    background: "#f0fdf4",
                    borderRadius: 12,
                    padding: "12px 16px",
                    fontSize: 13,
                    color: "#16a34a",
                    border: "1px solid #bbf7d0",
                  }}
                >
                  ✅ AI가 기사 정보를 분석했어요! 확인 후 수정해주세요.
                </div>
              )}
              <div
                style={{
                  background: "white",
                  borderRadius: 20,
                  padding: 20,
                  border: "1px solid #f0e8dc",
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    color: "#9a7f65",
                    fontWeight: 600,
                    marginBottom: 8,
                  }}
                >
                  카테고리
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 6,
                    marginBottom: 16,
                  }}
                >
                  {Object.keys(CATEGORY_EMOJIS).map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setManualCategory(cat)}
                      style={tagBtn(manualCategory === cat)}
                    >
                      {CATEGORY_EMOJIS[cat]} {cat}
                    </button>
                  ))}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "#9a7f65",
                    fontWeight: 600,
                    marginBottom: 6,
                  }}
                >
                  기사 제목
                </div>
                <input
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  style={{
                    ...inputStyle,
                    marginBottom: 14,
                    fontWeight: 600,
                    fontSize: 14,
                  }}
                />
                <div
                  style={{
                    fontSize: 12,
                    color: "#9a7f65",
                    fontWeight: 600,
                    marginBottom: 6,
                  }}
                >
                  한 줄 요약
                </div>
                <textarea
                  value={manualSummary}
                  onChange={(e) => setManualSummary(e.target.value)}
                  rows={3}
                  style={{ ...inputStyle, resize: "none", lineHeight: 1.6 }}
                />
              </div>
              <button
                onClick={handleAddNews}
                disabled={!manualTitle.trim()}
                style={{
                  width: "100%",
                  padding: "13px",
                  background: !manualTitle.trim() ? "#e0c9b0" : "#c8976a",
                  color: "white",
                  border: "none",
                  borderRadius: 14,
                  fontWeight: 800,
                  fontSize: 15,
                  cursor: !manualTitle.trim() ? "not-allowed" : "pointer",
                }}
              >
                🌿 감사 토론 시작하기
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ───── 뉴스 목록 ─────
  if (!selectedNews) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#fdf6ee",
          fontFamily: "'Segoe UI', 'Apple SD Gothic Neo', sans-serif",
        }}
      >
        <div
          style={{
            background: "white",
            borderBottom: "1px solid #f0e8dc",
            padding: "16px",
          }}
        >
          <div style={{ maxWidth: 640, margin: "0 auto" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 12,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  letterSpacing: 3,
                  color: "#c8976a",
                  fontWeight: 700,
                  textTransform: "uppercase",
                }}
              >
                Gratitude News
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {user.photoURL && (
                  <img
                    src={user.photoURL}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      border: "2px solid #f0e8dc",
                    }}
                  />
                )}
                <button
                  onClick={handleSignOut}
                  style={{
                    background: "none",
                    border: "1px solid #f0e8dc",
                    borderRadius: 20,
                    padding: "4px 12px",
                    fontSize: 12,
                    color: "#9a7f65",
                    cursor: "pointer",
                  }}
                >
                  로그아웃
                </button>
              </div>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-end",
              }}
            >
              <div>
                <h1
                  style={{
                    margin: 0,
                    fontSize: 22,
                    fontWeight: 800,
                    color: "#2d1f0e",
                    lineHeight: 1.3,
                  }}
                >
                  뉴스 속에서
                  <br />
                  감사를 찾다 🌿
                </h1>
                <p
                  style={{ margin: "6px 0 0", fontSize: 13, color: "#9a7f65" }}
                >
                  안녕하세요, {user.displayName || "방문자"}님 👋
                </p>
              </div>
              <button
                onClick={() => setShowAddNews(true)}
                style={{
                  background: "#c8976a",
                  color: "white",
                  border: "none",
                  borderRadius: 14,
                  padding: "10px 16px",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                + 뉴스 등록
              </button>
            </div>
          </div>
        </div>

        <div style={{ maxWidth: 640, margin: "0 auto", padding: "20px 16px" }}>
          {newsList.length === 0 && (
            <div
              style={{
                textAlign: "center",
                color: "#c4a882",
                padding: "60px 0",
                fontSize: 14,
              }}
            >
              <div style={{ fontSize: 40, marginBottom: 12 }}>🌱</div>
              아직 등록된 뉴스가 없어요.
              <br />첫 번째 뉴스를 등록해보세요!
            </div>
          )}
          {newsList.map((news) => (
            <div
              key={news.id}
              onClick={() => {
                setSelectedNews(news);
                setSortBy("likes");
                setComments([]);
              }}
              style={{
                background: "white",
                borderRadius: 20,
                padding: 20,
                marginBottom: 14,
                cursor: "pointer",
                border: "1px solid #f0e8dc",
                boxShadow: "0 2px 12px rgba(180,140,100,0.07)",
                transition: "transform 0.15s, box-shadow 0.15s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.boxShadow =
                  "0 6px 20px rgba(180,140,100,0.13)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
                e.currentTarget.style.boxShadow =
                  "0 2px 12px rgba(180,140,100,0.07)";
              }}
            >
              <div
                style={{ display: "flex", gap: 14, alignItems: "flex-start" }}
              >
                <div
                  style={{
                    fontSize: 26,
                    flexShrink: 0,
                    background: "#fdf6ee",
                    width: 50,
                    height: 50,
                    borderRadius: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {CATEGORY_EMOJIS[news.category] || "📰"}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      marginBottom: 6,
                      alignItems: "center",
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        fontSize: 11,
                        background: "#fff3e8",
                        color: "#c8976a",
                        padding: "2px 10px",
                        borderRadius: 20,
                        fontWeight: 700,
                        border: "1px solid #f5d8bb",
                      }}
                    >
                      {news.category}
                    </span>
                    <span style={{ fontSize: 11, color: "#c4a882" }}>
                      {news.date}
                    </span>
                    <span style={{ fontSize: 11, color: "#d4b896" }}>
                      by {news.addedBy}
                    </span>
                  </div>
                  <div
                    style={{
                      fontWeight: 700,
                      color: "#2d1f0e",
                      fontSize: 15,
                      lineHeight: 1.5,
                      marginBottom: 4,
                    }}
                  >
                    {news.title}
                  </div>
                  {news.summary && (
                    <div
                      style={{
                        fontSize: 13,
                        color: "#9a7f65",
                        lineHeight: 1.5,
                      }}
                    >
                      {news.summary}
                    </div>
                  )}
                  <div
                    style={{
                      marginTop: 10,
                      display: "flex",
                      gap: 12,
                      fontSize: 12,
                      color: "#c4a882",
                    }}
                  >
                    {news.url && (
                      <a
                        href={news.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          marginLeft: "auto",
                          color: "#c8976a",
                          fontSize: 11,
                          textDecoration: "none",
                          fontWeight: 600,
                        }}
                      >
                        원문 보기 →
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ───── 댓글 상세 ─────
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#fdf6ee",
        fontFamily: "'Segoe UI', 'Apple SD Gothic Neo', sans-serif",
      }}
    >
      <div
        style={{
          background: "white",
          borderBottom: "1px solid #f0e8dc",
          padding: "16px",
        }}
      >
        <div style={{ maxWidth: 640, margin: "0 auto" }}>
          <button
            onClick={() => {
              setSelectedNews(null);
              setComments([]);
            }}
            style={{
              background: "none",
              border: "none",
              color: "#c8976a",
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 700,
              padding: 0,
              marginBottom: 14,
            }}
          >
            ← 목록으로
          </button>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <div
              style={{
                fontSize: 24,
                background: "#fdf6ee",
                width: 46,
                height: 46,
                borderRadius: 12,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {CATEGORY_EMOJIS[selectedNews.category] || "📰"}
            </div>
            <div style={{ flex: 1 }}>
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  marginBottom: 6,
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    background: "#fff3e8",
                    color: "#c8976a",
                    padding: "2px 10px",
                    borderRadius: 20,
                    fontWeight: 700,
                    border: "1px solid #f5d8bb",
                  }}
                >
                  {selectedNews.category}
                </span>
                {selectedNews.url && (
                  <a
                    href={selectedNews.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: 11,
                      color: "#c8976a",
                      fontWeight: 600,
                      textDecoration: "none",
                    }}
                  >
                    원문 보기 →
                  </a>
                )}
              </div>
              <div
                style={{
                  fontWeight: 800,
                  color: "#2d1f0e",
                  fontSize: 16,
                  lineHeight: 1.5,
                }}
              >
                {selectedNews.title}
              </div>
              {selectedNews.summary && (
                <div
                  style={{
                    fontSize: 13,
                    color: "#9a7f65",
                    lineHeight: 1.6,
                    marginTop: 4,
                  }}
                >
                  {selectedNews.summary}
                </div>
              )}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 14,
              padding: "10px 0",
              borderTop: "1px solid #f0e8dc",
            }}
          >
            {[
              ["💛", comments.length, "감사댓글"],
              [
                "🌟",
                comments.reduce((s, c) => s + (c.likes || 0), 0),
                "총 공감",
              ],
            ].map(([em, val, label]) => (
              <div key={label} style={{ textAlign: "center", flex: 1 }}>
                <div
                  style={{ fontSize: 17, fontWeight: 800, color: "#c8976a" }}
                >
                  {em} {val}
                </div>
                <div style={{ fontSize: 11, color: "#9a7f65" }}>{label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 640, margin: "0 auto", padding: "16px" }}>
        <div
          style={{
            background: "white",
            borderRadius: 20,
            padding: 18,
            marginBottom: 20,
            border: "1px solid #f0e8dc",
            boxShadow: "0 2px 12px rgba(180,140,100,0.07)",
          }}
        >
          <div
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: "#2d1f0e",
              marginBottom: 12,
            }}
          >
            🌿 감사한 점 남기기
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginBottom: 12,
              padding: "8px 12px",
              background: "#fdf6ee",
              borderRadius: 10,
            }}
          >
            {user.photoURL && (
              <img
                src={user.photoURL}
                style={{ width: 24, height: 24, borderRadius: "50%" }}
              />
            )}
            <span style={{ fontSize: 13, color: "#6b4f35", fontWeight: 600 }}>
              {user.displayName || user.email}
            </span>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div
              style={{
                fontSize: 12,
                color: "#9a7f65",
                marginBottom: 6,
                fontWeight: 600,
              }}
            >
              어떤 관점의 감사인가요?
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {PERSPECTIVE_TAGS.map((tag) => (
                <button
                  key={tag}
                  onClick={() => setPerspective(tag)}
                  style={tagBtn(perspective === tag)}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
          <textarea
            placeholder="이 뉴스에서 감사하게 느껴진 점을 자유롭게 적어주세요..."
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            rows={3}
            style={{ ...inputStyle, resize: "none", lineHeight: 1.6 }}
          />
          <button
            onClick={addComment}
            style={{
              marginTop: 10,
              width: "100%",
              padding: "11px",
              background: "#c8976a",
              color: "white",
              border: "none",
              borderRadius: 12,
              fontWeight: 700,
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            감사 댓글 등록 💛
          </button>
        </div>

        <div style={{ marginBottom: 14 }}>
          <div
            style={{
              display: "flex",
              gap: 6,
              marginBottom: 6,
              flexWrap: "wrap",
            }}
          >
            <button
              onClick={() => setSortBy("recent")}
              style={tagBtn(sortBy === "recent")}
            >
              🕐 최신순
            </button>
            <button
              onClick={() => setSortBy("likes")}
              style={tagBtn(sortBy === "likes")}
            >
              🌟 공감순 (전체)
            </button>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              ["day", "오늘"],
              ["week", "이번 주"],
              ["month", "이번 달"],
              ["year", "올해"],
            ].map(([val, label]) => (
              <button
                key={val}
                onClick={() => setSortBy(val)}
                style={{ ...tagBtn(sortBy === val), fontSize: 11 }}
              >
                🌟 {label} 공감순
              </button>
            ))}
          </div>
        </div>

        {sorted.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              color: "#c4a882",
              padding: "48px 0",
              fontSize: 14,
            }}
          >
            <div style={{ fontSize: 36, marginBottom: 12 }}>🌱</div>
            아직 감사 댓글이 없어요.
            <br />첫 번째 감사를 남겨보세요!
          </div>
        ) : (
          sorted.map((comment, idx) => (
            <CommentCard
              key={comment.id}
              comment={comment}
              idx={idx}
              sortBy={sortBy}
              selectedNews={selectedNews}
              user={user}
              db={db}
              replyTo={replyTo}
              setReplyTo={setReplyTo}
              replyText={replyText}
              setReplyText={setReplyText}
              replyPerspective={replyPerspective}
              setReplyPerspective={setReplyPerspective}
              addReply={addReply}
              likeComment={likeComment}
              tagBtn={tagBtn}
              inputStyle={inputStyle}
            />
          ))
        )}
      </div>
    </div>
  );
}

function CommentCard({
  comment,
  idx,
  sortBy,
  selectedNews,
  user,
  db,
  replyTo,
  setReplyTo,
  replyText,
  setReplyText,
  replyPerspective,
  setReplyPerspective,
  addReply,
  likeComment,
  tagBtn,
  inputStyle,
}) {
  const [replies, setReplies] = useState([]);

  useEffect(() => {
    const q = query(
      collection(
        db,
        "news",
        selectedNews.id,
        "comments",
        comment.id,
        "replies",
      ),
      orderBy("createdAt", "asc"),
    );
    const unsub = onSnapshot(q, (snap) =>
      setReplies(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    );
    return unsub;
  }, [comment.id]);

  return (
    <div style={{ marginBottom: 14 }}>
      {idx === 0 && sortBy === "likes" && (comment.likes || 0) > 0 && (
        <div
          style={{
            fontSize: 11,
            color: "#c8976a",
            fontWeight: 700,
            marginBottom: 6,
            paddingLeft: 4,
          }}
        >
          🏆 가장 많은 공감을 받은 감사글
        </div>
      )}
      <div
        style={{
          background: "white",
          borderRadius: 18,
          padding: 16,
          border:
            idx === 0 && sortBy === "likes" && (comment.likes || 0) > 0
              ? "1.5px solid #e8c49a"
              : "1px solid #f0e8dc",
          boxShadow: "0 2px 10px rgba(180,140,100,0.06)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            marginBottom: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {comment.authorPhoto && (
              <img
                src={comment.authorPhoto}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: "50%",
                  border: "1.5px solid #f0e8dc",
                }}
              />
            )}
            <div>
              <span
                style={{
                  fontSize: 11,
                  background: "#fff3e8",
                  color: "#c8976a",
                  padding: "2px 8px",
                  borderRadius: 20,
                  fontWeight: 700,
                  border: "1px solid #f5d8bb",
                }}
              >
                {comment.perspective}
              </span>
              <span
                style={{
                  fontSize: 13,
                  color: "#6b4f35",
                  fontWeight: 700,
                  marginLeft: 6,
                }}
              >
                {comment.author}
              </span>
            </div>
          </div>
          <button
            onClick={() => likeComment(comment.id)}
            style={{
              background: "#fdf6ee",
              border: "1px solid #f0e8dc",
              borderRadius: 20,
              padding: "4px 12px",
              cursor: "pointer",
              fontSize: 13,
              color: "#c8976a",
              fontWeight: 700,
            }}
          >
            💛 {comment.likes || 0}
          </button>
        </div>
        <p
          style={{
            margin: "0 0 12px",
            color: "#3d2b1a",
            fontSize: 14,
            lineHeight: 1.8,
          }}
        >
          {comment.text}
        </p>
        <button
          onClick={() => setReplyTo(replyTo === comment.id ? null : comment.id)}
          style={{
            background: "none",
            border: "none",
            color: "#c8976a",
            cursor: "pointer",
            fontSize: 12,
            fontWeight: 700,
            padding: 0,
          }}
        >
          💬 대댓글 {replies.length > 0 ? `(${replies.length})` : "달기"}
        </button>
      </div>

      {replies.map((reply) => (
        <div
          key={reply.id}
          style={{
            marginLeft: 20,
            marginTop: 8,
            background: "#fffdf9",
            borderRadius: 14,
            padding: "12px 14px",
            border: "1px solid #f5e8d5",
          }}
        >
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              marginBottom: 6,
            }}
          >
            {reply.authorPhoto && (
              <img
                src={reply.authorPhoto}
                style={{ width: 20, height: 20, borderRadius: "50%" }}
              />
            )}
            <span
              style={{
                fontSize: 10,
                background: "#fff3e8",
                color: "#c8976a",
                padding: "2px 8px",
                borderRadius: 20,
                fontWeight: 700,
                border: "1px solid #f5d8bb",
              }}
            >
              {reply.perspective}
            </span>
            <span style={{ fontSize: 12, color: "#6b4f35", fontWeight: 700 }}>
              {reply.author}
            </span>
          </div>
          <p
            style={{
              margin: 0,
              color: "#5a3e28",
              fontSize: 13,
              lineHeight: 1.7,
            }}
          >
            {reply.text}
          </p>
        </div>
      ))}

      {replyTo === comment.id && (
        <div
          style={{
            marginLeft: 20,
            marginTop: 8,
            background: "white",
            borderRadius: 14,
            padding: 14,
            border: "1px solid #f0e8dc",
          }}
        >
          <div
            style={{
              fontSize: 12,
              color: "#9a7f65",
              fontWeight: 600,
              marginBottom: 8,
            }}
          >
            어떤 관점으로 공감하시나요?
          </div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 5,
              marginBottom: 8,
            }}
          >
            {PERSPECTIVE_TAGS.map((tag) => (
              <button
                key={tag}
                onClick={() => setReplyPerspective(tag)}
                style={{
                  ...tagBtn(replyPerspective === tag),
                  fontSize: 11,
                  padding: "4px 10px",
                }}
              >
                {tag}
              </button>
            ))}
          </div>
          <textarea
            placeholder="감사한 점에 공감하거나 다른 시각을 더해보세요..."
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            rows={2}
            style={{ ...inputStyle, resize: "none" }}
          />
          <button
            onClick={() => addReply(comment.id)}
            style={{
              marginTop: 8,
              width: "100%",
              padding: "9px",
              background: "#c8976a",
              color: "white",
              border: "none",
              borderRadius: 10,
              fontWeight: 700,
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            대댓글 등록
          </button>
        </div>
      )}
    </div>
  );
}
