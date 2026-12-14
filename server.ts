import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';

const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'submissions.json');

type EvaluationStage = 'ox-survival' | 'multiple-choice' | 'map-pin';

interface StageResult {
  stage: EvaluationStage;
  score: number;
  maxScore: number;
  correctCount: number;
  totalQuestions: number;
  timeSpentSeconds: number;
  submittedAt: string;
  answers: any[];
  survivedRounds?: number;
  achievedGoldenBell?: boolean;
  eliminatedAtRound?: number;
  averageDistanceKm?: number;
  bestDistanceKm?: number;
}

interface Submission {
  id: string;
  studentId: string;
  studentName: string;
  password?: string;
  stage?: EvaluationStage;
  score: number;
  maxScore?: number;
  correctCount: number;
  totalQuestions: number;
  timeSpentSeconds: number;
  submittedAt: string;
  answers: any[];
  stages?: Partial<Record<EvaluationStage, StageResult>>;
}

let submissions: Submission[] = [];

function loadData() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DATA_FILE)) {
      const content = fs.readFileSync(DATA_FILE, 'utf-8');
      submissions = JSON.parse(content);
    } else {
      submissions = [
        {
          id: 'demo-1',
          studentId: '20101',
          studentName: '강백호',
          stage: 'multiple-choice',
          score: 90,
          maxScore: 100,
          correctCount: 27,
          totalQuestions: 30,
          timeSpentSeconds: 310,
          submittedAt: new Date(Date.now() - 3600000 * 2).toISOString(),
          answers: [],
        },
        {
          id: 'demo-2',
          studentId: '20102',
          studentName: '서태웅',
          stage: 'multiple-choice',
          score: 100,
          maxScore: 100,
          correctCount: 30,
          totalQuestions: 30,
          timeSpentSeconds: 265,
          submittedAt: new Date(Date.now() - 3600000 * 1.5).toISOString(),
          answers: [],
        },
      ];
      fs.writeFileSync(DATA_FILE, JSON.stringify(submissions, null, 2), 'utf-8');
    }
  } catch (err) {
    console.error('Failed to load submissions file:', err);
    submissions = [];
  }
}

function saveData() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(submissions, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save submissions file:', err);
  }
}

loadData();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.post('/api/teacher/login', (req, res) => {
    const { password } = req.body;
    if (password === 'teacher2026' || password === '1234') {
      res.json({ success: true, message: '인증 성공' });
    } else {
      res.status(401).json({
        success: false,
        message: '교사 비밀번호가 일치하지 않습니다. (기본값: teacher2026 또는 1234)',
      });
    }
  });

  app.get('/api/submissions', (_req, res) => {
    res.json({
      success: true,
      data: submissions,
    });
  });

  app.post('/api/submissions', (req, res) => {
    const {
      studentId,
      studentName,
      password,
      stage = 'multiple-choice',
      score,
      maxScore,
      correctCount,
      totalQuestions,
      answers,
      timeSpentSeconds,
      stageResult,
    } = req.body;

    if (!studentId || !studentName) {
      return res.status(400).json({ success: false, message: '학번과 이름을 입력해주세요.' });
    }

    const cleanId = String(studentId).trim();
    const cleanName = String(studentName).trim();
    const existingIndex = submissions.findIndex((s) => s.studentId === cleanId);

    const incomingStageResult: StageResult = stageResult || {
      stage,
      score: Number(score) || 0,
      maxScore: Number(maxScore) || 100,
      correctCount: Number(correctCount) || 0,
      totalQuestions: Number(totalQuestions) || 20,
      timeSpentSeconds: Number(timeSpentSeconds) || 0,
      submittedAt: new Date().toISOString(),
      answers: Array.isArray(answers) ? answers : [],
    };

    if (existingIndex >= 0) {
      const prev = submissions[existingIndex];
      if (prev.password && password && prev.password !== password) {
        return res.status(403).json({
          success: false,
          message: '이미 등록된 학번이며 입력한 비밀번호가 이전 기록 비밀번호와 일치하지 않습니다.',
        });
      }

      const prevStages: Partial<Record<EvaluationStage, StageResult>> = { ...(prev.stages || {}) };
      // Preserve legacy multiple-choice record if prev didn't have stages
      if (!prev.stages && (!prev.stage || prev.stage === 'multiple-choice')) {
        prevStages['multiple-choice'] = {
          stage: 'multiple-choice',
          score: prev.score,
          maxScore: prev.maxScore || 100,
          correctCount: prev.correctCount,
          totalQuestions: prev.totalQuestions,
          timeSpentSeconds: prev.timeSpentSeconds,
          submittedAt: prev.submittedAt,
          answers: prev.answers || [],
        };
      }
      prevStages[incomingStageResult.stage] = incomingStageResult;

      const updatedSubmission: Submission = {
        ...prev,
        studentName: cleanName,
        password: password ? String(password) : prev.password,
        stage: incomingStageResult.stage,
        score: incomingStageResult.score,
        maxScore: incomingStageResult.maxScore,
        correctCount: incomingStageResult.correctCount,
        totalQuestions: incomingStageResult.totalQuestions,
        timeSpentSeconds: incomingStageResult.timeSpentSeconds,
        submittedAt: incomingStageResult.submittedAt,
        answers: incomingStageResult.answers,
        stages: prevStages,
      };

      submissions[existingIndex] = updatedSubmission;
      saveData();
      return res.json({ success: true, data: updatedSubmission });
    } else {
      const newSubmission: Submission = {
        id: `sub-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        studentId: cleanId,
        studentName: cleanName,
        password: password ? String(password) : '',
        stage: incomingStageResult.stage,
        score: incomingStageResult.score,
        maxScore: incomingStageResult.maxScore,
        correctCount: incomingStageResult.correctCount,
        totalQuestions: incomingStageResult.totalQuestions,
        timeSpentSeconds: incomingStageResult.timeSpentSeconds,
        submittedAt: incomingStageResult.submittedAt,
        answers: incomingStageResult.answers,
        stages: {
          [incomingStageResult.stage]: incomingStageResult,
        },
      };

      submissions.unshift(newSubmission);
      saveData();
      return res.json({ success: true, data: newSubmission });
    }
  });

  app.delete('/api/submissions/:id', (req, res) => {
    const { id } = req.params;
    submissions = submissions.filter((s) => s.id !== id);
    saveData();
    res.json({ success: true, message: '삭제되었습니다.' });
  });

  app.delete('/api/submissions', (_req, res) => {
    submissions = [];
    saveData();
    res.json({ success: true, message: '모든 탐구 기록이 초기화되었습니다.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
