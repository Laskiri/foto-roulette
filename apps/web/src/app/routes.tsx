import { Navigate, type RouteObject } from 'react-router';
import { Tv } from '../screens/Tv/Tv';
import { Home } from './Home';
import { Layout } from './Layout';
import { PlayerApp } from './PlayerApp';

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/r/:code', element: <PlayerApp /> },
      { path: '/tv/:code', element: <Tv /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];
