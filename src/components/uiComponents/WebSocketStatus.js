import React from 'react';
import { Flex, Text, Badge, IconButton } from '@chakra-ui/react';
import { FaWifi } from '@react-icons/all-files/fa/FaWifi';
import { FaExclamationTriangle } from '@react-icons/all-files/fa/FaExclamationTriangle';
import { FaSpinner } from '@react-icons/all-files/fa/FaSpinner';
import { FaPlug } from '@react-icons/all-files/fa/FaPlug';
import { FaRedo } from '@react-icons/all-files/fa/FaRedo';
import { Tooltip } from '../ui/tooltip';
import { useWebSocketConnection } from './hooks/useWebSocketConnection';
import { useRequestWatch } from './hooks/useRequestWatch';

/**
 * WebSocket connection status indicator component with icons
 */
export const WebSocketStatus = ({ showDetails = false, onReconnect, compact = false }) => {
    const { 
        connectionState, 
        queuedMessages, 
        isDisconnected, 
        forceReconnect 
    } = useWebSocketConnection();
    // Requests to the game server waiting a while (a list, a refresh): say so, not just "Online".
    const slowRequests = useRequestWatch();

    const getStatusColor = () => {
        switch (connectionState) {
            case 'READY': return 'green';
            case 'CONNECTING':
            case 'AUTHENTICATING': return 'yellow';
            case 'CLOSING':
            case 'DISCONNECTED':
            case 'CLOSED': return 'red';
            default: return 'gray';
        }
    };

    const getStatusText = () => {
        switch (connectionState) {
            case 'READY': return compact ? 'Online' : 'Connected';
            case 'CONNECTING': return 'Connecting...';
            case 'AUTHENTICATING': return 'Auth...';
            case 'CLOSING': return 'Closing...';
            case 'DISCONNECTED': return compact ? 'Offline' : 'Disconnected';
            case 'CLOSED': return 'Closed';
            default: return 'Unknown';
        }
    };

    const getStatusIcon = () => {
        const iconProps = { size: compact ? 12 : 14 };
        switch (connectionState) {
            case 'READY': return <FaWifi {...iconProps} />;
            case 'CONNECTING':
            case 'AUTHENTICATING': return <FaSpinner {...iconProps} className="fa-spin" />;
            case 'CLOSING':
            case 'DISCONNECTED':
            case 'CLOSED': return <FaExclamationTriangle {...iconProps} />;
            default: return <FaPlug {...iconProps} />;
        }
    };

    const handleReconnect = () => {
        if (onReconnect) {
            onReconnect();
        } else {
            forceReconnect();
        }
    };    return (
        <Flex align="center" gap={compact ? 2 : 3}>
            <Tooltip 
                content={isDisconnected ? "Click to reconnect" : `WebSocket ${connectionState.toLowerCase()}`}
            >
                <Flex 
                    align="center" 
                    gap={1} 
                    cursor={isDisconnected ? "pointer" : "default"}
                    onClick={isDisconnected ? handleReconnect : undefined}
                    _hover={isDisconnected ? { opacity: 0.8 } : {}}
                    transition="opacity 0.2s"
                >
                    {getStatusIcon()}
                    <Badge 
                        colorScheme={getStatusColor()} 
                        variant="solid"
                        size={compact ? "sm" : "md"}
                    >
                        {getStatusText()}
                    </Badge>
                </Flex>
            </Tooltip>
            
            {showDetails && queuedMessages > 0 && (
                <Tooltip content={`${queuedMessages} messages waiting to be sent`}>
                    <Text fontSize="xs" color="orange.400" fontWeight="medium">
                        {queuedMessages} queued
                    </Text>
                </Tooltip>
            )}
            
            {showDetails && slowRequests > 0 && !isDisconnected && (
                <Tooltip content="Requests to the game server are taking longer than usual. They time out after 30 s.">
                    <Flex align="center" gap={1} color="orange.300">
                        <FaSpinner size={10} className="fa-spin" />
                        <Text fontSize="xs" fontWeight="medium">
                            {compact ? `Waiting (${slowRequests})` : `Waiting for the game server (${slowRequests})`}
                        </Text>
                    </Flex>
                </Tooltip>
            )}

            {showDetails && isDisconnected && (
                <Tooltip content="Force reconnect WebSocket">
                    <IconButton
                        size="sm"
                        variant="ghost"
                        colorScheme="blue"
                        onClick={handleReconnect}
                        aria-label="Reconnect WebSocket"
                        _hover={{ bg: "blue.50" }}
                    >
                        <FaRedo size={12} />
                    </IconButton>
                </Tooltip>
            )}
        </Flex>
    );
};

export default WebSocketStatus;
