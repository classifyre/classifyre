
# WorkflowDetailDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`description` | string
`owner` | [WorkflowOwnerDto](WorkflowOwnerDto.md)
`mine` | boolean
`inputs` | [Array&lt;WorkflowInputDto&gt;](WorkflowInputDto.md)
`outputs` | [Array&lt;WorkflowOutputDto&gt;](WorkflowOutputDto.md)
`engineSourceId` | string
`storagePlaceId` | string
`sourceId` | string
`scheduleEnabled` | boolean
`scheduleCron` | string
`scheduleTimezone` | string
`lastRun` | [WorkflowRunDto](WorkflowRunDto.md)
`publishedAt` | Date
`builds` | [WorkflowProductDto](WorkflowProductDto.md)
`updatedAt` | Date
`revision` | number
`cells` | [Array&lt;WorkflowCellDto&gt;](WorkflowCellDto.md)
`packages` | Array&lt;string&gt;
`variables` | object
`secretNames` | Array&lt;string&gt;
`results` | [Array&lt;WorkflowResultTableDto&gt;](WorkflowResultTableDto.md)
`dataProducts` | [Array&lt;WorkflowDataProductDto&gt;](WorkflowDataProductDto.md)
`canKeepResults` | boolean
`agentAccess` | boolean
`engineName` | string
`storage` | [StoragePlaceDto](StoragePlaceDto.md)

## Example

```typescript
import type { WorkflowDetailDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "name": null,
  "description": null,
  "owner": null,
  "mine": null,
  "inputs": null,
  "outputs": null,
  "engineSourceId": null,
  "storagePlaceId": null,
  "sourceId": null,
  "scheduleEnabled": null,
  "scheduleCron": null,
  "scheduleTimezone": null,
  "lastRun": null,
  "publishedAt": null,
  "builds": null,
  "updatedAt": null,
  "revision": null,
  "cells": null,
  "packages": null,
  "variables": null,
  "secretNames": null,
  "results": null,
  "dataProducts": null,
  "canKeepResults": null,
  "agentAccess": null,
  "engineName": null,
  "storage": null,
} satisfies WorkflowDetailDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowDetailDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


