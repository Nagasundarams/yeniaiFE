import { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

// ✅ Add SpeechRecognition typings so TS stops complaining
declare global {
  interface SpeechRecognition extends EventTarget {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: (event: SpeechRecognitionEvent) => void;
    onend: () => void;
    start: () => void;
    stop: () => void;
  }

  interface SpeechRecognitionEvent extends Event {
    readonly results: SpeechRecognitionResultList;
    readonly resultIndex: number;
  }

  interface SpeechRecognitionResultList {
    readonly length: number;
    [index: number]: SpeechRecognitionResult;
  }

  interface SpeechRecognitionResult {
    readonly length: number;
    readonly isFinal: boolean;
    [index: number]: SpeechRecognitionAlternative;
  }

  interface SpeechRecognitionAlternative {
    readonly transcript: string;
    readonly confidence: number;
  }

  interface Window {
    SpeechRecognition: {
      new (): SpeechRecognition;
    };
    webkitSpeechRecognition: {
      new (): SpeechRecognition;
    };
  }
}

export default function AllInterview() {
  const location = useLocation();

  const jobRole = location.state?.jobRole || "Business Analyst – Banking Domain";
  const company = location.state?.company || "Generic";

  const [questions, setQuestions] = useState<string[]>([]);
  const [_currentQ, setCurrentQ] = useState(0);
  const [chat, setChat] = useState<{ type: "q" | "a"; text: string }[]>([]);
  const [progress, setProgress] = useState("");
  const [seconds, setSeconds] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const camStream = useRef<MediaStream | null>(null);
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const recordedChunks = useRef<BlobPart[]>([]);
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [endEnabled, setEndEnabled] = useState(false);

  const recognition = useRef<SpeechRecognition | null>(null);
  const [isAnswering, setIsAnswering] = useState(false);
  const silenceTimerRef = useRef<number | null>(null);
  const chatRef = useRef<HTMLDivElement | null>(null);

  const [screen, setScreen] = useState<"interview" | "report">("interview");
  const [reportData, setReportData] = useState<any>(null);

  const API_KEY = "AIzaSyD6c5Olclce-6pi-IcAVsSO4U3q_JoZauU";
  const [roleName, _setRoleName] = useState<string>(jobRole);
  const [config] = useState<{ pace: number }>({ pace: 1.0 });

  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [microphoneDevices, setMicrophoneDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string | undefined>(undefined);
  const [selectedMicId, setSelectedMicId] = useState<string | undefined>(undefined);

  // Timer
  useEffect(() => {
    if (screen === "interview") {
      const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
      return () => clearInterval(timer);
    }
  }, [screen]);

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  // Load Questions API
  const loadQuestions = async (role: string) => {
    try {
      const res = await fetch(
          `https://yeniai.metaverse911.in/ai/questions?role=${encodeURIComponent(role)}`
      );
      if (!res.ok) throw new Error(`HTTP error! Status: ${res.status}`);
      const data = await res.json();

      const roleData = data.reverse().find(
          (q: any) => q.role.toLowerCase() === role.toLowerCase()
      );
      if (!roleData || !roleData.questions)
        return ["Tell me about yourself.", "Why do you want this role?"];

      let technicalQs = roleData.questions
          .sort(() => 0.5 - Math.random())
          .slice(0, 10);
      return [
        "Tell me about yourself.",
        "Now we will go into technical questions according to this job role.",
        ...technicalQs,
      ];
    } catch (e) {
      console.error("Error fetching questions:", e);
      return ["Tell me about yourself.", "Why do you want this role?"];
    }
  };

  // Camera + Questions setup
  useEffect(() => {
    if (screen !== "interview") return;

    (async () => {
      try {
        if (typeof window !== "undefined" && window.isSecureContext === false) {
          throw new Error(
            "Camera and microphone require HTTPS or 79.137.75.167 in modern browsers."
          );
        }

        const getUserMediaSafe = async (
          constraints: MediaStreamConstraints
        ): Promise<MediaStream> => {
          const nav: any = navigator as any;
          if (nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === "function") {
            return nav.mediaDevices.getUserMedia(constraints);
          }
          const legacyGetUserMedia =
            nav.getUserMedia || nav.webkitGetUserMedia || nav.mozGetUserMedia || nav.msGetUserMedia;
          if (legacyGetUserMedia) {
            return new Promise<MediaStream>((resolve, reject) => {
              legacyGetUserMedia.call(nav, constraints, resolve, reject);
            });
          }
          throw new Error("getUserMedia is not supported in this browser");
        };

        const constraints: MediaStreamConstraints = {
          video: selectedCameraId ? { deviceId: { exact: selectedCameraId } } : true,
          audio: selectedMicId ? { deviceId: { exact: selectedMicId } } : true,
        };

        camStream.current = await getUserMediaSafe(constraints);
        if (videoRef.current) videoRef.current.srcObject = camStream.current;

        if (typeof MediaRecorder !== "undefined") {
          mediaRecorder.current = new MediaRecorder(camStream.current, {
            mimeType: "video/webm;codecs=vp9",
          });
          mediaRecorder.current.ondataavailable = (e) => {
            if (e.data.size > 0) recordedChunks.current.push(e.data);
          };
          mediaRecorder.current.start(1000);
        }

        if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          setCameraDevices(devices.filter((d) => d.kind === "videoinput"));
          setMicrophoneDevices(devices.filter((d) => d.kind === "audioinput"));
        }
      } catch (err) {
        console.error("Camera error:", err);
        alert("Failed to start camera");
      }

      const qs = await loadQuestions(roleName);
      setQuestions(qs);
      setProgress(`1/${qs.length} Questions`);
      askQuestion(0, qs);
    })();

    return () => {
      stopMediaTracks();
    };
  }, [screen]);

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [chat]);

  const askQuestion = (index: number, qs = questions) => {
    if (index >= qs.length) {
      endInterview();
      return;
    }
    setChat((prev) =>
        prev.some((c) => c.text === `Q: ${qs[index]}`)
            ? prev
            : [...prev, { type: "q", text: `Q: ${qs[index]}` }]
    );

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(qs[index]);
        utter.rate = config.pace;
        window.speechSynthesis.speak(utter);
      } catch {}
    }
  };

  const startAnswer = () => {
    if (!("webkitSpeechRecognition" in window || "SpeechRecognition" in window)) {
      alert("Speech recognition not supported in this browser");
      return;
    }
    // @ts-ignore
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition.current = new SR();
    recognition.current.lang = "en-US";
    recognition.current.interimResults = true;
    recognition.current.continuous = true;

    let finalTranscript = "";
    recognition.current.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalTranscript += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      const ans = finalTranscript + interim;
      setChat((prev) => {
        const copy = [...prev];
        if (copy[copy.length - 1]?.type === "a") {
          copy[copy.length - 1].text = "A: " + ans;
        } else {
          copy.push({ type: "a", text: "A: " + ans });
        }
        return copy;
      });

      if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = window.setTimeout(() => {
        try { recognition.current && recognition.current.stop(); } catch {}
      }, 3000);
    };

    recognition.current.onend = () => {
      setIsAnswering(false);
      // fallback if empty answer
      setChat((prev) => {
        const copy = [...prev];
        const last = copy[copy.length - 1];
        if (last && last.type === "a") {
          const content = last.text.replace(/^A:\s*/i, "").trim();
          if (!content) last.text = "A: I don't know";
        }
        return copy;
      });

      setCurrentQ((q) => {
        const next = q + 1;
        setProgress(`${next + 1}/${questions.length} Questions`);
        const minEnd = Math.min(6, questions.length);
        setEndEnabled(next + 1 >= minEnd);
        if (next < questions.length) askQuestion(next);
        else endInterview();
        return next;
      });
    };

    recognition.current.start();
    setIsAnswering(true);
  };

  const stopMediaTracks = () => {
    if (camStream.current) {
      camStream.current.getTracks().forEach((t) => t.stop());
      camStream.current = null;
    }
  };

  // END INTERVIEW + GEMINI API CALL
  const endInterview = async () => {
    if (mediaRecorder.current && mediaRecorder.current.state === "recording") {
      mediaRecorder.current.stop();
    }
    stopMediaTracks();

    window.setTimeout(async () => {
      if (recordedChunks.current.length > 0) {
        setVideoBlob(new Blob(recordedChunks.current, { type: "video/webm" }));
      } else {
        setVideoBlob(new Blob([], { type: "video/webm" }));
      }

      // Transcript
      const transcript = chat.map((c) => c.text).join("\n");
      const interactionTime = formatTime(seconds);
      const totalQuestions = questions.length;

      let completedInterviews = parseInt(localStorage.getItem("completedInterviews") || "0");
      completedInterviews += 1;
      localStorage.setItem("completedInterviews", String(completedInterviews));

      const prompt = `You are an AI teacher providing a detailed feedback report based on a mock interview for the role: ${roleName}. The report should be written in a supportive and encouraging tone, addressing the interviewee directly. Analyze the following transcript and provide feedback in JSON format with the following structure:

{
  "overallPerformance": "string (e.g., Novice, Intermediate, Advanced, Expert)",
  "interactionTime": "${interactionTime}",
  "totalQuestions": ${totalQuestions},
  "communication": {
    "rating": "string (e.g., Novice, Intermediate, Advanced, Expert)",
    "explanation": "string (detailed encouraging advice based on specific examples from the transcript)"
  },
  "technicalSkills": {
    "rating": "string (e.g., Novice, Intermediate, Advanced, Expert)",
    "explanation": "string (detailed encouraging advice based on specific examples from the transcript)"
  },
  "problemSolvingSkills": {
    "rating": "string (e.g., Novice, Intermediate, Advanced, Expert)",
    "explanation": "string (detailed encouraging advice based on specific examples from the transcript)"
  },
  "clarity": {
    "rating": "string (e.g., Novice, Intermediate, Advanced, Expert)",
    "explanation": "string (detailed encouraging advice based on specific examples from the transcript)"
  },
  "bodyLanguage": {
    "rating": "string (e.g., Novice, Intermediate, Advanced, Expert)",
    "explanation": "string (detailed encouraging advice based on specific examples from the transcript, inferred from response patterns)"
  },
  "speakingPace": {
    "rating": "string (e.g., Slow, Average, Fast)",
    "value": "number (e.g., 140 WPM)",
    "explanation": "string (detailed encouraging advice based on specific examples from the transcript)"
  },
  "fillerWords": {
    "rating": "string (e.g., Low, Average, High)",
    "value": "number (e.g., 32)",
    "explanation": "string (detailed encouraging advice based on specific examples from the transcript)"
  },
  "detailedFeedback": "string paragraph (comprehensive and encouraging feedback, including specific examples from the responses and actionable steps to improve)"
}

Transcript:
${transcript}`;

      if (!API_KEY) {
        setReportData({
          overallPerformance: "Intermediate",
          interactionTime,
          totalQuestions,
          communication: { rating: "Intermediate", explanation: "Your communication showed potential, especially when you introduced yourself, but try to elaborate more on your points to strengthen your delivery." },
          technicalSkills: { rating: "Novice", explanation: "When asked about JavaScript, your response touched on basics but lacked depth—consider reviewing arrays and functions to build confidence." },
          problemSolvingSkills: { rating: "Intermediate", explanation: "You handled the scenario question decently, but adding more structured steps could showcase your skills better." },
          clarity: { rating: "Intermediate", explanation: "Your answers were understandable, like when you explained your experience, but adding structure could enhance clarity." },
          bodyLanguage: { rating: "Intermediate", explanation: "Your responses suggest engagement, but varying your tone could reflect more confidence." },
          speakingPace: { rating: "Average", value: 140, explanation: "Your pace was steady, though speeding up slightly on key points could keep the interviewer engaged." },
          fillerWords: { rating: "Average", value: 20, explanation: "You used 'um' a few times, especially in the technical question—practice pausing to reduce these." },
          detailedFeedback: "You’ve made a solid start with your mock interview! Your introduction was a good opening, but when discussing technical topics like JavaScript, you could expand on concepts like loops or event handling to show deeper knowledge. For example, try structuring your answers with a clear beginning, middle, and end—your scenario response could benefit from this. Reducing filler words like 'um' and practicing concise explanations will also help. Keep up the effort, and consider reviewing online tutorials or mock sessions to refine your skills. You’re on the right path!",
        });
        setScreen("report");
        return;
      }

      try {
        const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent?key=${API_KEY}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
            }
        );
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        const data = await res.json();
        let aiResponse = data.candidates[0].content.parts[0].text
            .replace(/```json|```/g, "")
            .trim();
        const parsed = JSON.parse(aiResponse);
        setReportData(parsed);
      } catch (err) {
        console.error("Gemini API error:", err);
        alert("Failed to get Gemini evaluation. Using placeholder data: " + (err as Error).message);
        setReportData({
          overallPerformance: "Intermediate",
          interactionTime,
          totalQuestions,
          communication: { rating: "Intermediate", explanation: "Your communication showed potential, especially when you introduced yourself, but try to elaborate more on your points to strengthen your delivery." },
          technicalSkills: { rating: "Novice", explanation: "When asked about JavaScript, your response touched on basics but lacked depth—consider reviewing arrays and functions to build confidence." },
          problemSolvingSkills: { rating: "Intermediate", explanation: "You handled the scenario question decently, but adding more structured steps could showcase your skills better." },
          clarity: { rating: "Intermediate", explanation: "Your answers were understandable, like when you explained your experience, but adding structure could enhance clarity." },
          bodyLanguage: { rating: "Intermediate", explanation: "Your responses suggest engagement, but varying your tone could reflect more confidence." },
          speakingPace: { rating: "Average", value: 140, explanation: "Your pace was steady, though speeding up slightly on key points could keep the interviewer engaged." },
          fillerWords: { rating: "Average", value: 20, explanation: "You used 'um' a few times, especially in the technical question—practice pausing to reduce these." },
          detailedFeedback: "You’ve made a solid start with your mock interview! Your introduction was a good opening, but when discussing technical topics like JavaScript, you could expand on concepts like loops or event handling to show deeper knowledge. For example, try structuring your answers with a clear beginning, middle, and end—your scenario response could benefit from this. Reducing filler words like 'um' and practicing concise explanations will also help. Keep up the effort, and consider reviewing online tutorials or mock sessions to refine your skills. You’re on the right path!",
        });
      }

      setScreen("report");
    }, 500);
  };

  const toggleMic = () => {
    if (camStream.current) {
      const audioTracks = camStream.current.getAudioTracks();
      if (audioTracks[0]) {
        const enabled = !audioTracks[0].enabled;
        audioTracks[0].enabled = enabled;
        setMicOn(enabled);
      }
    }
  };

  const toggleCam = () => {
    if (camStream.current) {
      const videoTracks = camStream.current.getVideoTracks();
      if (videoTracks[0]) {
        const enabled = !videoTracks[0].enabled;
        videoTracks[0].enabled = enabled;
        setCamOn(enabled);
      }
    }
  };

  const getRatingWidth = (rating: string) => {
    const levels = ["Novice", "Intermediate", "Advanced", "Expert"];
    return (levels.indexOf(rating) + 1) * 25;
  };

  return (
      <div className="w-screen h-screen flex flex-col bg-gray-50">
        {/*{screen === "role" && (*/}
        {/*  <div style={{ padding: "20px", textAlign: "center" }}>*/}
        {/*    <h2 style={{ color: "#1a73e8" }}>Enter Job Role</h2>*/}
        {/*    <input*/}
        {/*      type="text"*/}
        {/*      value={roleName}*/}
        {/*      onChange={(e) => setRoleName(e.target.value)}*/}
        {/*      placeholder="e.g. Business Analyst"*/}
        {/*      style={{ padding: "10px", width: "300px", margin: "10px auto", display: "block" }}*/}
        {/*    />*/}
        {/*    <button*/}
        {/*      onClick={() => setScreen("interview")}*/}
        {/*      style={{ display: "block", margin: "10px auto", padding: "10px 20px", background: "#1a73e8", color: "white", border: "none", borderRadius: "6px", cursor: "pointer" }}*/}
        {/*    >*/}
        {/*      Start Interview*/}
        {/*    </button>*/}
        {/*  </div>*/}
        {/*)}*/}
        {/* INTERVIEW */}
        {screen === "interview" && (
            <div style={{ display: "flex", flexDirection: "column", flex: 1, width: "100%", height: "100%", minHeight: 0 }}>
              {/* Topbar */}
              <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    padding: "15px 30px",
                    background: "#fff",
                    borderBottom: "1px solid #e0e0e0",
                    position: "relative",
                  }}
              >
                <button
                    onClick={() => setScreen("interview")}
                    style={{
                      position: "absolute",
                      left: "20px",
                      background: "#e53935",
                      color: "#fff",
                      border: "none",
                      padding: "8px 16px",
                      borderRadius: "6px",
                    }}
                >
                  ⬅ Back
                </button>
                <h3 style={{ margin: 0, fontSize: "24px", color: "#1a73e8" }}>
                  AI Interview
                </h3>
              </div>

              <div
                  style={{
                    display: "flex",
                    flex: 1,
                    gap: "20px",
                    minHeight: 0,
                    width: "100%",
                    height: "100%",
                    padding: "0",
                  }}
              >
                {/* Camera Section */}
                <div
                    style={{
                      flex: 1,
                      display: "flex",
                      flexDirection: "column",
                      gap: "15px",
                      minWidth: 0,
                      minHeight: 0,
                    }}
                >
                  <div
                      style={{
                        flex: 1,
                        border: "2px solid #1a73e8",
                        borderRadius: "10px",
                        overflow: "hidden",
                        position: "relative",
                        background: "#000",
                      }}
                  >
                    <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                    <div
                        style={{
                          position: "absolute",
                          bottom: "15px",
                          left: "50%",
                          transform: "translateX(-50%)",
                          display: "flex",
                          gap: "15px",
                        }}
                    >
                      <button id="micBtn" className={`control-btn ${!micOn ? "off" : ""}`} onClick={toggleMic}>
                        <i className="fa-solid fa-microphone"></i>
                      </button>
                      <button id="camBtn" className={`control-btn ${!camOn ? "off" : ""}`} onClick={toggleCam}>
                        <i className="fa-solid fa-video"></i>
                      </button>
                    </div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                    <select
                      value={selectedCameraId || ""}
                      onChange={async (e) => {
                        setSelectedCameraId(e.target.value || undefined);
                        setScreen((s) => s); // trigger
                        try {
                          if (camStream.current) camStream.current.getTracks().forEach((t) => t.stop());
                          const stream = await navigator.mediaDevices.getUserMedia({
                            video: e.target.value ? { deviceId: { exact: e.target.value } } : true,
                            audio: selectedMicId ? { deviceId: { exact: selectedMicId } } : true,
                          });
                          camStream.current = stream;
                          if (videoRef.current) videoRef.current.srcObject = stream;
                        } catch {}
                      }}
                      style={{ flex: 1, padding: "8px", border: "1px solid #ccc", borderRadius: "6px" }}
                    >
                      <option value="">Camera Selection</option>
                      {cameraDevices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${d.deviceId}`}</option>
                      ))}
                    </select>
                    <select
                      value={selectedMicId || ""}
                      onChange={async (e) => {
                        setSelectedMicId(e.target.value || undefined);
                        try {
                          if (camStream.current) camStream.current.getTracks().forEach((t) => t.stop());
                          const stream = await navigator.mediaDevices.getUserMedia({
                            video: selectedCameraId ? { deviceId: { exact: selectedCameraId } } : true,
                            audio: e.target.value ? { deviceId: { exact: e.target.value } } : true,
                          });
                          camStream.current = stream;
                          if (videoRef.current) videoRef.current.srcObject = stream;
                        } catch {}
                      }}
                      style={{ flex: 1, padding: "8px", border: "1px solid #ccc", borderRadius: "6px" }}
                    >
                      <option value="">Microphone Selection</option>
                      {microphoneDevices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>{d.label || `Mic ${d.deviceId}`}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Question Section */}
                <div
                    style={{
                      flex: 1,
                      border: "1px solid #ddd",
                      borderRadius: "10px",
                      overflow: "hidden",
                      display: "flex",
                      flexDirection: "column",
                      minWidth: 0,
                      minHeight: 0,
                    }}
                >
                  <div
                      style={{
                        background: "#1a73e8",
                        color: "#fff",
                        padding: "15px",
                        fontWeight: 600,
                      }}
                  >
                    {jobRole} <br />
                    <small>Company: {company}</small>
                  </div>
                  <div
                      style={{
                        flex: 1,
                        padding: "15px",
                        background: "#f9fbfd",
                        overflowY: "auto",
                      }}
                          ref={chatRef}
                  >
                    {chat.map((c, i) => (
                        <div
                            key={i}
                            style={{
                              background: c.type === "q" ? "#1a73e8" : "#e6f4ea",
                              color: c.type === "q" ? "#fff" : "#2e7d32",
                              padding: "12px 15px",
                              borderRadius: "8px",
                              marginBottom: "10px",
                            }}
                        >
                          {c.text}
                        </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div
                  style={{
                    height: "60px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0 20px",
                    background: "#fff",
                    borderTop: "1px solid #e0e0e0",
                  }}
              >
                <div>{progress}</div>
                <div>{formatTime(seconds)}</div>
                <div>
                  <button
                      onClick={startAnswer}
                      disabled={isAnswering}
                      style={{
                        padding: "8px 20px",
                        background: "#1a73e8",
                        color: "#fff",
                        border: "none",
                        borderRadius: "6px",
                        marginRight: "10px",
                      }}
                  >
                    Answer
                  </button>
                  <button
                      onClick={endInterview}
                      disabled={!endEnabled}
                      style={{
                        padding: "8px 20px",
                        background: "#e53935",
                        color: "#fff",
                        border: "none",
                        borderRadius: "6px",
                        opacity: endEnabled ? 1 : 0.6,
                      }}
                  >
                    End
                  </button>
                </div>
              </div>
            </div>
        )}

        {/* REPORT */}
        {screen === "report" && reportData && (
            <div style={{ padding: "20px" }}>
              <button
                  onClick={() => (window.location.href = "/evaluation/1")}
                  style={{
                    background: "#e53935",
                    color: "#fff",
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: "6px",
                    marginBottom: "20px",
                  }}
              >
                ⬅ Back
              </button>
              <h2 style={{ color: "#1a73e8", textAlign: "center" }}>
                Detailed Feedback
              </h2>

              {/* Video + Transcript */}
              <div style={{ display: "flex", gap: "20px", marginBottom: "20px" }}>
                <div
                    style={{
                      flex: 1,
                      border: "2px solid #1a73e8",
                      borderRadius: "10px",
                      overflow: "hidden",
                    }}
                >
                  {videoBlob ? (
                      <video
                          controls
                          style={{ width: "100%", height: "100%" }}
                          src={URL.createObjectURL(videoBlob)}
                      />
                  ) : (
                      "No video recorded"
                  )}
                </div>
                <div
                    style={{
                      flex: 1,
                      border: "2px solid #1a73e8",
                      borderRadius: "10px",
                      padding: "15px",
                      background: "#fff",
                      height: "300px",
                      overflowY: "auto",
                    }}
                >
                  <h4 style={{ color: "#1a73e8" }}>Transcript</h4>
                  {chat.map((c, i) => (
                      <p key={i}>{c.text}</p>
                  ))}
                </div>
              </div>

              {/* Metrics */}
              <div style={{ display: "flex", gap: "20px", marginBottom: "20px" }}>
                <MetricCard label="Interaction Time" value={reportData.interactionTime} />
                <MetricCard label="Total Questions" value={reportData.totalQuestions} />
                <MetricCard label="Overall Performance" value={reportData.overallPerformance} />
              </div>

              {/* Skills */}
              {["communication", "technicalSkills", "problemSolvingSkills", "clarity", "bodyLanguage"].map(
                  (key) => {
                    const section: any = (reportData as any)?.[key];
                    if (!section) return null;
                    return (
                        <div key={key} style={{ marginBottom: "20px" }}>
                          <h4 style={{ color: "#1a73e8", marginBottom: "5px" }}>
                            {key.replace(/([A-Z])/g, " $1")}
                          </h4>
                          <div
                              style={{
                                height: "10px",
                                background: "#e0e0e0",
                                borderRadius: "5px",
                              }}
                          >
                            <div
                                style={{
                                  height: "100%",
                                  width: `${getRatingWidth(section.rating)}%`,
                                  background: "#1a73e8",
                                }}
                            />
                          </div>
                          <div
                              style={{
                                fontSize: "12px",
                                color: "#666",
                                marginTop: "5px",
                              }}
                          >
                            Novice &nbsp;&nbsp; Intermediate &nbsp;&nbsp; Advanced
                            &nbsp;&nbsp; Expert
                          </div>
                          <p style={{ fontSize: "14px", color: "#444" }}>
                            {section.explanation}
                          </p>
                        </div>
                    );
                  }
              )}

              {/* Speaking Pace + Filler Words */}
              <div style={{ display: "flex", gap: "20px", marginBottom: "20px" }}>
                <CircleMetric
                    title="Speaking Pace"
                    value={`${reportData.speakingPace.value} WPM`}
                    rating={reportData.speakingPace.rating}
                    explanation={reportData.speakingPace.explanation}
                />
                <CircleMetric
                    title="Filler Words"
                    value={reportData.fillerWords.value}
                    rating={reportData.fillerWords.rating}
                    explanation={reportData.fillerWords.explanation}
                />
              </div>

              {/* Final Feedback */}
              <div
                  style={{
                    background: "#fff",
                    padding: "20px",
                    borderRadius: "10px",
                  }}
              >
                <h4 style={{ color: "#1a73e8" }}>Detailed Feedback for You</h4>
                <p>{reportData.detailedFeedback}</p>
              </div>
            </div>
        )}
      </div>
  );
}

// Sub-components
function MetricCard({ label, value }: { label: string; value: string | number }) {
  return (
      <div
          style={{
            flex: 1,
            textAlign: "center",
            background: "#f9fbfd",
            borderRadius: "8px",
            padding: "15px",
          }}
      >
        <div style={{ fontSize: "18px", fontWeight: 600, color: "#333" }}>
          {value}
        </div>
        <div>{label}</div>
      </div>
  );
}

function CircleMetric({
                        title,
                        value,
                        rating,
                        explanation,
                      }: {
  title: string;
  value: string | number;
  rating: string;
  explanation: string;
}) {
  return (
      <div
          style={{
            flex: 1,
            textAlign: "center",
            background: "#f9fbfd",
            borderRadius: "8px",
            padding: "15px",
          }}
      >
        <h4 style={{ color: "#1a73e8" }}>{title}</h4>
        <div
            style={{
              width: "100px",
              height: "100px",
              borderRadius: "50%",
              background: "#1a73e8",
              color: "#fff",
              fontSize: "18px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "10px auto",
            }}
        >
          {value}
        </div>
        <p>{rating}</p>
        <p style={{ fontSize: "14px", color: "#444" }}>{explanation}</p>
      </div>
  );
}
