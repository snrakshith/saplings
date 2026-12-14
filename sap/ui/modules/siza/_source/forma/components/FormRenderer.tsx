import React, { useState } from 'react';
import { useForm, FormProvider } from 'react-hook-form';
import styled from 'styled-components';
import { Form, Answer } from '../types';
import QuestionRenderer from './QuestionRenderer';

const FormContainer = styled.form`
  display: flex;
  flex-direction: column;
  gap: 2rem;
`;

const SubmitButton = styled.button`
  padding: 1rem 2rem;
  background: #007bff;
  color: white;
  border: none;
  border-radius: 8px;
  font-size: 1.1rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
  align-self: flex-start;

  &:hover {
    background: #0056b3;
    transform: translateY(-1px);
  }

  &:disabled {
    background: #6c757d;
    cursor: not-allowed;
    transform: none;
  }
`;

const EmailField = styled.div`
  margin-bottom: 2rem;
`;

const EmailLabel = styled.label`
  display: block;
  font-size: 1rem;
  font-weight: 500;
  color: #333;
  margin-bottom: 0.5rem;
`;

const EmailInput = styled.input`
  width: 100%;
  padding: 0.75rem;
  border: 1px solid #dee2e6;
  border-radius: 6px;
  font-size: 1rem;
  transition: border-color 0.2s ease;

  &:focus {
    outline: none;
    border-color: #007bff;
  }
`;

interface FormRendererProps {
  form: Form;
  onSubmit: (answers: Answer[], userEmail?: string) => void | Promise<void>;
}

const FormRenderer: React.FC<FormRendererProps> = ({ form, onSubmit }) => {
  const [userEmail, setUserEmail] = useState('');
  const methods = useForm({shouldUnregister:true});
  const watched=methods.watch();
  const visible=(values:Record<string,any>)=>{const active=new Map<string,unknown>();return form.questions.filter(q=>{if(q.visibleIf&&active.get(q.visibleIf.questionId)!==q.visibleIf.equals)return false;const value=values[q.id];active.set(q.id,q.type==='number'&&value!==undefined&&value!==''?Number(value):q.type==='checkbox'&&typeof value==='string'?[value]:value);return true;});};
  const activeQuestions=visible(watched);

  const onFormSubmit = async (data: Record<string,any>) => {
    const answers: Answer[] = visible(data).flatMap(question => {
      let value=data[question.id];
      if(value===undefined||value===null||value===''||value===false)return [];
      if(question.type==='number'||question.type==='rating')value=Number(value);
      if(question.type==='checkbox'&&!Array.isArray(value))value=[value];
      return [{questionId:question.id,value}];
    });
    await onSubmit(answers, form.settings.collectEmail ? userEmail : undefined);
  };

  return (
    <FormProvider {...methods}>
      <FormContainer onSubmit={methods.handleSubmit(onFormSubmit)}>
        {form.settings.collectEmail && (
          <EmailField>
            <EmailLabel>Email Address</EmailLabel>
            <EmailInput
              type="email" required
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
              placeholder="Enter your email address"
            />
          </EmailField>
        )}

        {activeQuestions.map((question, index) => (<React.Fragment key={question.id}>{question.section&&(index===0||activeQuestions[index-1].section!==question.section)&&<h2>{question.section}</h2>}
          <QuestionRenderer
            key={question.id}
            question={question}
            questionNumber={index + 1}
            totalQuestions={activeQuestions.length}
            showProgressBar={form.settings.showProgressBar}
          /></React.Fragment>
        ))}

        <SubmitButton type="submit" disabled={methods.formState.isSubmitting}>
          {methods.formState.isSubmitting ? 'Submitting...' : 'Submit'}
        </SubmitButton>
      </FormContainer>
    </FormProvider>
  );
};

export default FormRenderer;
