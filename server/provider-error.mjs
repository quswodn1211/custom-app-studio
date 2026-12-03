export async function providerError(response) {
  let code;
  try { code=(await response.json()).error?.code; } catch {}
  const errors={
    invalid_api_key:'EC2 서버의 OpenAI API 키를 확인해주세요.',
    model_not_found:'서버의 OpenAI 모델 이름과 모델 접근 권한을 확인해주세요.',
    insufficient_quota:'OpenAI API 프로젝트의 결제 잔액과 사용 한도를 확인해주세요.'
  };
  const statuses={
    401:'EC2 서버의 OpenAI API 키 인증에 실패했습니다.',
    403:'OpenAI 프로젝트의 모델 접근 및 Responses API 쓰기 권한을 확인해주세요.',
    429:'OpenAI 요청 한도에 도달했습니다. 잠시 후 다시 시도해주세요.',
    400:'OpenAI가 요청 형식을 거부했습니다. 설정한 모델의 구조화 출력 지원을 확인해주세요.'
  };
  const message=Object.hasOwn(errors,code)?errors[code]:statuses[response.status];
  return Object.assign(new Error(message||'OpenAI 요청에 실패했습니다. 잠시 후 다시 시도해주세요.'),{status:response.status===429?429:502});
}
