const RAW_API_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:8000'
).replace(/\/+$/, '');

const API_BASE_URL = RAW_API_URL.endsWith('/api')
  ? RAW_API_URL
  : `${RAW_API_URL}/api`;

const PASSCODE_STORAGE_KEY = 'quiz_studio_app_passcode';

let passcodePromptHandler = null;
let pendingPasscodePromise = null;

export function getSavedPasscode() {
  try {
    return localStorage.getItem(PASSCODE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setSavedPasscode(passcode) {
  try {
    const trimmed = String(passcode || '').trim();
    if (trimmed) {
      localStorage.setItem(PASSCODE_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(PASSCODE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearSavedPasscode() {
  try {
    localStorage.removeItem(PASSCODE_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function registerPasscodePromptHandler(handler) {
  passcodePromptHandler = handler;
  return () => {
    if (passcodePromptHandler === handler) {
      passcodePromptHandler = null;
    }
  };
}

function promptForPasscode(message) {
  if (!passcodePromptHandler) {
    return Promise.resolve(null);
  }
  if (!pendingPasscodePromise) {
    pendingPasscodePromise = Promise.resolve(passcodePromptHandler({ message })).finally(
      () => {
        pendingPasscodePromise = null;
      }
    );
  }
  return pendingPasscodePromise;
}

function extractErrorMessage(data, status) {
  if (!data) {
    return `Lỗi máy chủ (HTTP ${status}).`;
  }
  if (typeof data.detail === 'string') {
    return data.detail;
  }
  if (Array.isArray(data.detail) && data.detail.length > 0) {
    return data.detail
      .map((item) => {
        if (typeof item === 'string') return item;
        const msg = item.msg || 'Dữ liệu không hợp lệ';
        return msg.replace(/^Value error,\s*/i, '');
      })
      .join(' • ');
  }
  return `Yêu cầu thất bại (HTTP ${status}).`;
}

async function request(path, options = {}, { skipPasscodePrompt = false } = {}) {
  const { headers, body, ...rest } = options;
  const isFormData = body instanceof FormData;
  const savedPasscode = getSavedPasscode();

  const requestHeaders = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(savedPasscode ? { 'X-App-Passcode': savedPasscode } : {}),
    ...headers,
  };

  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: requestHeaders,
    body,
    ...rest,
  });

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;

  if (response.status === 401 && !skipPasscodePrompt) {
    const newPasscode = await promptForPasscode(extractErrorMessage(data, 401));
    if (newPasscode) {
      return request(
        path,
        {
          ...options,
          headers: {
            ...headers,
            'X-App-Passcode': newPasscode,
          },
        },
        { skipPasscodePrompt: true }
      );
    }
    throw new Error(extractErrorMessage(data, 401));
  }

  if (!response.ok) {
    throw new Error(extractErrorMessage(data, response.status));
  }

  return data;
}

export const api = {
  getHealth: () => request('/health', {}, { skipPasscodePrompt: true }),
  verifyPasscode: (passcode) =>
    request(
      '/auth/verify-passcode',
      {
        method: 'POST',
        headers: { 'X-App-Passcode': String(passcode || '').trim() },
      },
      { skipPasscodePrompt: true }
    ),
  getQuizzes: () => request('/quizzes'),
  createQuiz: (payload) =>
    request('/quizzes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getQuiz: (quizId) => request(`/quizzes/${quizId}`),
  updateQuiz: (quizId, payload) =>
    request(`/quizzes/${quizId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteQuiz: (quizId) =>
    request(`/quizzes/${quizId}`, {
      method: 'DELETE',
    }),
  createQuestion: (quizId, payload) =>
    request(`/quizzes/${quizId}/questions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createQuestionsBulk: (quizId, questions) =>
    request(`/quizzes/${quizId}/questions/bulk`, {
      method: 'POST',
      body: JSON.stringify(questions),
    }),
  updateQuestion: (questionId, payload) =>
    request(`/questions/${questionId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteQuestion: (questionId) =>
    request(`/questions/${questionId}`, {
      method: 'DELETE',
    }),
  createAttempt: (payload) =>
    request('/attempts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getExcelTemplateUrl: () => `${API_BASE_URL}/template-excel`,
  importExcel: (quizId, file) => {
    const formData = new FormData();
    formData.append('file', file);
    return request(`/quizzes/${quizId}/import-excel`, {
      method: 'POST',
      body: formData,
    });
  },
  generateWithAI: ({ text, file, numQuestions, questionTypes, apiKey }) => {
    const formData = new FormData();
    formData.append('text', text || '');
    formData.append('num_questions', String(numQuestions || 5));
    formData.append('question_types', JSON.stringify(questionTypes || ['mcq']));
    if (apiKey) {
      formData.append('api_key', apiKey);
    }
    if (file) {
      formData.append('file', file);
    }
    return request('/ai/generate', {
      method: 'POST',
      body: formData,
    });
  },
  getReportsOverview: () => request('/reports/overview'),
  getQuizReports: (quizId) => request(`/quizzes/${quizId}/reports`),
  previewDocxImport: (files) => {
    const formData = new FormData();
    files.forEach((file) => {
      formData.append('files', file);
    });
    return request('/import/docx-preview', {
      method: 'POST',
      body: formData,
    });
  },
  saveDocxImport: (payload) =>
    request('/quizzes/import-docx', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
