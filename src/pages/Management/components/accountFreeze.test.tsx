import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import UserTable, { User } from './UserTable';
import UserToolbar from './UserToolbar';
import { freezeUser, unfreezeUser } from '@/api/manage/userApis';

jest.mock('@/api/manage/userApis', () => ({ freezeUser: jest.fn(), unfreezeUser: jest.fn() }));
jest.mock('@/api/manage/deptManage', () => ({ getValidDept: async () => ({ data: [] }) }));

const user: User = {
  userId: 7, username: 'student', name: '测试用户', status: 1, createTime: '',
  email: '', phone: null, dept: null, role: '', isMember: false,
};
const tableProps = {
  loading: false, roleOptions: [], selectedRows: [], onSelectionChange: jest.fn(),
  onView: jest.fn(), pagination: { current: 1, pageSize: 10, total: 1, onChange: jest.fn() },
};

test('列表刷新后同一菜单从冻结切换为解冻，确认后调用对应接口', async () => {
  function List() {
    const [status, setStatus] = useState<0 | 1>(1);
    return <UserTable {...tableProps} currentUserId={9} users={[{ ...user, status }]}
      refreshUsers={() => setStatus(value => value === 1 ? 0 : 1)} />;
  }
  render(<List />);
  for (const [action, api, nextStatus] of [
    ['冻结', freezeUser, '冻结'], ['解冻', unfreezeUser, '正常'],
  ] as const) {
    fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: new RegExp(action + '账户') }));
    const dialog = await screen.findByRole('dialog', { name: '确认' + action + '该用户？' });
    fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(action.split('').join('\\s*')) }));
    await waitFor(() => expect(api).toHaveBeenCalledWith(user.userId));
    await within(screen.getByRole('table')).findByText(nextStatus);
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  }
});

test('自己的菜单和包含自己的批量选择都禁用冻结', async () => {
  const { unmount } = render(<UserTable {...tableProps} users={[user]} currentUserId={7} refreshUsers={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '更多操作' }));
  expect(await screen.findByRole('menuitem', { name: /冻结账户/ })).toHaveAttribute('aria-disabled', 'true');
  unmount();
  render(<UserToolbar searchText="" onSearchChange={jest.fn()} selectedStatus="" onStatusChange={jest.fn()}
    statusOptions={[]} selectedRole="" onRoleChange={jest.fn()} selectedDept="" onDeptChange={jest.fn()}
    roleOptions={[]} selectedRows={[user, { ...user, userId: 9 }]} selectedRowsCount={2} selectedRowIds={[9, 7]}
    currentUserId={7} onClearSelection={jest.fn()} refreshUsers={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /批量操作/ }));
  expect(await screen.findByRole('menuitem', { name: /冻结账户/ })).toHaveAttribute('aria-disabled', 'true');
});
