import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  defaultVisible?: boolean;
}

export const PasswordInput: React.FC<PasswordInputProps> = ({
  className = '',
  defaultVisible = false,
  ...props
}) => {
  const [visible, setVisible] = useState(defaultVisible);

  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`${className} pr-10`}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex items-center justify-center px-3 text-slate-500 transition-colors hover:text-[#1F1F6B] focus:outline-none focus-visible:text-[#1F1F6B] dark:text-slate-400 dark:hover:text-white"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
};
